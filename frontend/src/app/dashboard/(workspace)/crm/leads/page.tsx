'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarClock, Clock3, Download, KanbanSquare, List, Search } from 'lucide-react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';

import { Badge } from '@/components/ui/misc';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { LeadDetailDrawer } from '@/features/dashboard/crm/lead-detail';
import { crmDate, LEAD_STATUSES, statusLabel, statusTone } from '@/features/dashboard/crm/shared';
import { ListSkeleton } from '@/features/dashboard/list-skeleton';
import { Pagination } from '@/features/dashboard/pagination';
import { useDebounced } from '@/features/dashboard/use-debounced';
import { api, toApiError } from '@/lib/api/client';
import type { Paginated } from '@/lib/api/types';
import { cn } from '@/lib/utils/cn';

interface Lead {
  id: number;
  name: string;
  company: string;
  email: string;
  phone: string;
  status: string;
  status_display: string;
  priority: string;
  priority_display: string;
  source_display: string;
  expected_budget: string;
  next_follow_up_at: string | null;
  has_client: boolean;
  created_at: string;
}

interface KanbanColumn {
  status: string;
  status_display: string;
  /** العدد الكامل — البطاقات المعروضة مقصوصة على حد العمود */
  count: number;
  closed: boolean;
  leads: Lead[];
}

const PAGE_SIZE = 25;

const DAY = 86_400_000;

/** منذ متى ينتظر العميل المحتمل: «اليوم»، «أمس»، «منذ 5 أيام». */
function waitingLabel(iso: string): string {
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / DAY);
  if (days <= 0) return 'اليوم';
  if (days === 1) return 'أمس';
  if (days === 2) return 'منذ يومين';
  return days <= 10 ? `منذ ${days} أيام` : `منذ ${days} يومًا`;
}

/** موعد المتابعة التالية ونبرته: المتأخر أحمر، ما يحل اليوم كهرماني. */
function followUpState(iso: string | null): { label: string; tone: string } | null {
  if (!iso) return null;
  const due = new Date(iso);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const label = new Intl.DateTimeFormat('ar', {
    day: 'numeric',
    month: 'short',
    numberingSystem: 'latn',
  }).format(due);
  if (due < today) return { label: `متأخرة · ${label}`, tone: 'text-danger' };
  if (due.getTime() < today.getTime() + DAY) return { label: 'اليوم', tone: 'text-warning' };
  return { label, tone: 'text-muted' };
}

const PRIORITY_TONE: Record<string, 'default' | 'warning' | 'danger'> = {
  high: 'warning',
  urgent: 'danger',
};

export default function LeadsPage() {
  const { can } = useAuth();
  const queryClient = useQueryClient();
  const toast = useToast();

  const [view, setView] = useState<'kanban' | 'table'>('kanban');
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounced(search.trim());
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [showClosed, setShowClosed] = useState(false);
  // ?open=<id> يفتح درج العميل المحتمل مباشرة: روابط تذكير المتابعة والطلبات تصل إليه
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const [selectedId, setSelectedId] = useState<number | null>(() => {
    const open = Number(searchParams.get('open'));
    return Number.isInteger(open) && open > 0 ? open : null;
  });

  function closeDrawer() {
    setSelectedId(null);
    // يُزال ?open من الرابط فلا يعود الدرج عند التحديث
    if (searchParams.has('open')) router.replace(pathname, { scroll: false });
  }

  const canExport = can('crm.export_leads');

  const tableQuery = useQuery({
    queryKey: ['leads', 'table', debouncedSearch, statusFilter, page],
    enabled: view === 'table',
    queryFn: async () => {
      const { data } = await api.get<Paginated<Lead>>('/leads/', {
        params: {
          page,
          page_size: PAGE_SIZE,
          ...(debouncedSearch ? { search: debouncedSearch } : {}),
          ...(statusFilter ? { status: statusFilter } : {}),
        },
      });
      return data;
    },
    placeholderData: (previous) => previous,
  });

  const kanbanKey = ['leads', 'kanban', debouncedSearch, showClosed] as const;
  const kanbanQuery = useQuery({
    queryKey: kanbanKey,
    enabled: view === 'kanban',
    queryFn: async () => {
      const { data } = await api.get<KanbanColumn[]>('/leads/kanban/', {
        params: {
          ...(debouncedSearch ? { search: debouncedSearch } : {}),
          ...(showClosed ? { include_closed: 1 } : {}),
        },
      });
      return data;
    },
  });

  /**
   * نقل البطاقة متفائل: تنتقل فورًا ثم يؤكدها الخادم، وعند الفشل تعود إلى
   * عمودها. كانت تنتظر إعادة الجلب فتقفز البطاقة بعد ثانية.
   */
  const moveStatus = useMutation({
    mutationFn: ({ id, status }: { id: number; status: string }) =>
      api.patch(`/leads/${id}/`, { status }),
    onMutate: async ({ id, status }) => {
      await queryClient.cancelQueries({ queryKey: kanbanKey });
      const previous = queryClient.getQueryData<KanbanColumn[]>(kanbanKey);
      if (previous) {
        const moving = previous.flatMap((column) => column.leads).find((lead) => lead.id === id);
        queryClient.setQueryData<KanbanColumn[]>(
          kanbanKey,
          previous.map((column) => {
            const without = column.leads.filter((lead) => lead.id !== id);
            const removed = without.length !== column.leads.length;
            if (column.status === status && moving) {
              return {
                ...column,
                count: column.count + (removed ? 0 : 1),
                leads: [{ ...moving, status }, ...without],
              };
            }
            return removed ? { ...column, count: column.count - 1, leads: without } : column;
          }),
        );
      }
      return { previous };
    },
    onError: (error, _variables, context) => {
      if (context?.previous) queryClient.setQueryData(kanbanKey, context.previous);
      toast.error(toApiError(error).detail);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['leads'] }),
  });

  async function exportCsv() {
    try {
      const response = await api.get('/leads/export/', { responseType: 'blob' });
      const url = URL.createObjectURL(response.data as Blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'leads.csv';
      link.click();
      URL.revokeObjectURL(url);
    } catch (error) {
      toast.error(toApiError(error).detail);
    }
  }

  return (
    <div>
      <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-h2 font-semibold">العملاء المحتملون</h1>
          <p className="mt-1 text-sm text-muted">تابع كل فرصة من أول تواصل حتى التعاقد.</p>
        </div>
        <div className="flex items-center gap-2">
          {canExport ? (
            <button
              type="button"
              onClick={exportCsv}
              className="inline-flex min-h-11 items-center gap-2 rounded border border-border px-4 text-sm hover:bg-surface-hover"
            >
              <Download className="size-4" aria-hidden="true" />
              تصدير CSV
            </button>
          ) : null}
          <div className="inline-flex rounded border border-border p-0.5">
            <button
              type="button"
              onClick={() => setView('kanban')}
              aria-pressed={view === 'kanban'}
              className={cn(
                'inline-flex min-h-10 items-center gap-1.5 rounded px-3 text-sm',
                view === 'kanban' ? 'bg-primary text-primary-foreground' : 'text-muted',
              )}
            >
              <KanbanSquare className="size-4" aria-hidden="true" />
              لوحة
            </button>
            <button
              type="button"
              onClick={() => setView('table')}
              aria-pressed={view === 'table'}
              className={cn(
                'inline-flex min-h-10 items-center gap-1.5 rounded px-3 text-sm',
                view === 'table' ? 'bg-primary text-primary-foreground' : 'text-muted',
              )}
            >
              <List className="size-4" aria-hidden="true" />
              جدول
            </button>
          </div>
        </div>
      </header>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative min-w-56 flex-1">
          <Search
            className="pointer-events-none absolute inset-y-0 start-3 my-auto size-4 text-muted"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
            placeholder="بحث بالاسم أو البريد أو الهاتف"
            aria-label="بحث في العملاء المحتملين"
            className="min-h-11 w-full rounded border border-border-strong bg-background ps-9 pe-3 text-sm"
          />
        </div>
        {view === 'table' ? (
          <select
            value={statusFilter}
            onChange={(event) => {
              setStatusFilter(event.target.value);
              setPage(1);
            }}
            aria-label="تصفية بالحالة"
            className="min-h-11 rounded border border-border-strong bg-background px-3 text-sm"
          >
            <option value="">كل الحالات</option>
            {LEAD_STATUSES.map((status) => (
              <option key={status.value} value={status.value}>
                {status.label}
              </option>
            ))}
          </select>
        ) : (
          <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 px-1 text-sm">
            <input
              type="checkbox"
              checked={showClosed}
              onChange={(event) => setShowClosed(event.target.checked)}
              className="size-4"
            />
            إظهار المنتهية (مكتمل، دائم، مرفوض، مؤرشف)
          </label>
        )}
      </div>

      {view === 'kanban' ? (
        kanbanQuery.isLoading ? (
          <ListSkeleton />
        ) : (
          <div className="flex gap-3 overflow-x-auto pb-4">
            {kanbanQuery.data?.map((column) => (
              <section
                key={column.status}
                aria-label={`${column.status_display}: ${column.count}`}
                className={cn(
                  'flex w-80 shrink-0 flex-col rounded-xl border border-border bg-surface-hover/40',
                  column.closed && 'opacity-80',
                )}
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => {
                  const id = Number(event.dataTransfer.getData('text/plain'));
                  if (id) moveStatus.mutate({ id, status: column.status });
                }}
              >
                <div className="flex items-center justify-between border-b border-border p-3">
                  <h2 className="text-sm font-medium">{column.status_display}</h2>
                  <span className="rounded-full bg-surface-hover px-2 text-xs text-muted">
                    <span className="num">{column.count}</span>
                  </span>
                </div>
                <ul className="flex flex-col gap-2 p-2">
                  {column.leads.map((lead) => (
                    <li
                      key={lead.id}
                      draggable
                      onDragStart={(event) =>
                        event.dataTransfer.setData('text/plain', String(lead.id))
                      }
                      className="cursor-grab rounded-lg border border-border bg-surface transition-colors hover:border-primary/50"
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedId(lead.id)}
                        className="block w-full p-3 pb-2 text-start"
                      >
                        <span className="flex items-start justify-between gap-2">
                          <span className="min-w-0">
                            <span className="truncate-line block text-sm font-medium">
                              {lead.name || '—'}
                            </span>
                            {lead.company ? (
                              <span className="truncate-line block text-xs text-muted">
                                {lead.company}
                              </span>
                            ) : null}
                          </span>
                          {PRIORITY_TONE[lead.priority] ? (
                            <Badge tone={PRIORITY_TONE[lead.priority]} className="shrink-0">
                              {lead.priority_display}
                            </Badge>
                          ) : null}
                        </span>
                        <span className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
                          <span className="inline-flex items-center gap-1">
                            <Clock3 className="size-3.5" aria-hidden="true" />
                            {waitingLabel(lead.created_at)}
                          </span>
                          {lead.source_display ? <span>{lead.source_display}</span> : null}
                          {lead.expected_budget && lead.expected_budget !== 'غير محدد' ? (
                            <span className="num">{lead.expected_budget}</span>
                          ) : null}
                        </span>
                        {(() => {
                          const next = followUpState(lead.next_follow_up_at);
                          return next ? (
                            <span
                              className={cn(
                                'mt-1.5 flex items-center gap-1 text-xs font-medium',
                                next.tone,
                              )}
                            >
                              <CalendarClock className="size-3.5" aria-hidden="true" />
                              المتابعة: <span className="num">{next.label}</span>
                            </span>
                          ) : null;
                        })()}
                      </button>
                      {/* بديل السحب للوحة المفاتيح واللمس: نقل البطاقة باختيار الحالة */}
                      <div className="px-3 pb-3">
                        <select
                          value={lead.status}
                          onChange={(event) =>
                            moveStatus.mutate({ id: lead.id, status: event.target.value })
                          }
                          aria-label={`نقل ${lead.name || 'العميل المحتمل'} إلى حالة`}
                          className="min-h-9 w-full rounded border border-border bg-background px-2 text-xs"
                        >
                          {LEAD_STATUSES.map((status) => (
                            <option key={status.value} value={status.value}>
                              نقل إلى: {status.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </li>
                  ))}
                  {!column.leads.length ? (
                    <li className="rounded-lg border border-dashed border-border p-4 text-center text-xs text-muted">
                      اسحب بطاقة إلى هنا
                    </li>
                  ) : null}
                </ul>
                {column.count > column.leads.length ? (
                  // العمود مقصوص: الباقي في الجدول بتصفية هذه الحالة
                  <button
                    type="button"
                    onClick={() => {
                      setStatusFilter(column.status);
                      setPage(1);
                      setView('table');
                    }}
                    className="m-2 mt-0 min-h-10 rounded border border-dashed border-border text-xs text-primary hover:bg-surface-hover"
                  >
                    عرض الكل (<span className="num">{column.count}</span>) في الجدول
                  </button>
                ) : null}
              </section>
            ))}
          </div>
        )
      ) : tableQuery.isLoading ? (
        <ListSkeleton />
      ) : (
        <>
          <div className="overflow-x-auto rounded-lg border border-border bg-surface">
            <table className="w-full min-w-[44rem] text-sm">
              <thead>
                <tr className="border-b border-border text-xs text-muted">
                  <th scope="col" className="px-4 py-3 text-start font-medium">
                    الاسم
                  </th>
                  <th scope="col" className="px-4 py-3 text-start font-medium">
                    الحالة
                  </th>
                  <th scope="col" className="px-4 py-3 text-start font-medium">
                    المصدر
                  </th>
                  <th scope="col" className="px-4 py-3 text-start font-medium">
                    الأولوية
                  </th>
                  <th scope="col" className="px-4 py-3 text-start font-medium">
                    متابعة
                  </th>
                  <th scope="col" className="px-4 py-3 text-start font-medium">
                    تاريخ
                  </th>
                </tr>
              </thead>
              <tbody>
                {tableQuery.data?.results.map((lead) => (
                  <tr
                    key={lead.id}
                    onClick={() => setSelectedId(lead.id)}
                    className="cursor-pointer border-b border-border last:border-0 hover:bg-surface-hover/50"
                  >
                    <td className="px-4 py-3">
                      {/* زر حقيقي في الخلية الأولى: الصف يصله التنقل بلوحة المفاتيح */}
                      <button
                        type="button"
                        onClick={(event) => {
                          event.stopPropagation();
                          setSelectedId(lead.id);
                        }}
                        className="text-start font-medium hover:text-primary hover:underline"
                      >
                        {lead.name || '—'}
                      </button>
                      <p className="text-xs text-muted">{lead.company || lead.email}</p>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={cn(
                          'inline-flex rounded-full px-2 py-0.5 text-xs',
                          statusTone(lead.status),
                        )}
                      >
                        {statusLabel(lead.status)}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-muted">{lead.source_display}</td>
                    <td className="px-4 py-3 text-muted">{lead.priority_display}</td>
                    <td className="num px-4 py-3 text-muted">{crmDate(lead.next_follow_up_at)}</td>
                    <td className="num px-4 py-3 text-muted">{crmDate(lead.created_at)}</td>
                  </tr>
                ))}
                {tableQuery.data && !tableQuery.data.results.length ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-12 text-center text-muted">
                      {debouncedSearch || statusFilter
                        ? 'لا نتائج مطابقة.'
                        : 'لا عملاء محتملون بعد. سيظهرون هنا تلقائيًا عند وصول طلبات المشاريع.'}
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
          <Pagination
            page={tableQuery.data?.current_page ?? page}
            totalPages={tableQuery.data?.total_pages ?? 1}
            count={tableQuery.data?.count ?? 0}
            onPageChange={setPage}
          />
        </>
      )}

      {selectedId ? <LeadDetailDrawer leadId={selectedId} onClose={closeDrawer} /> : null}
    </div>
  );
}
