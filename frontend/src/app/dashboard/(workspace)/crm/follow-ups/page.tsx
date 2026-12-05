'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarClock, Check, Plus } from 'lucide-react';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';

import { useToast } from '@/contexts/ToastContext';
import { crmDateTime, fromLocalInput, shiftDate } from '@/features/dashboard/crm/shared';
import { ListSkeleton } from '@/features/dashboard/list-skeleton';
import { Pagination } from '@/features/dashboard/pagination';
import { useDebounced } from '@/features/dashboard/use-debounced';
import { api, toApiError } from '@/lib/api/client';
import type { Paginated } from '@/lib/api/types';
import { cn } from '@/lib/utils/cn';

interface FollowUp {
  id: number;
  lead: number | null;
  client: number | null;
  title: string;
  due_at: string;
  status: string;
  status_display: string;
  is_overdue: boolean;
  target_name: string;
}

interface LeadOption {
  id: number;
  name: string;
  company: string;
}

/**
 * «المعلّقة» هي الافتراضي: كانت الصفحة تبدأ بـ«الكل» فتختلط المنجزة
 * والملغاة بما يحتاج فعلًا إلى متابعة اليوم.
 */
const FILTERS = [
  { value: 'pending', label: 'المعلّقة', params: { status: 'pending' } },
  { value: 'today', label: 'اليوم', params: { due: 'today' } },
  { value: 'week', label: 'هذا الأسبوع', params: { due: 'week' } },
  { value: 'overdue', label: 'متأخرة', params: { due: 'overdue' } },
  { value: 'all', label: 'الكل', params: {} },
] as const;

const PAGE_SIZE = 25;

const inputClass = 'min-h-11 w-full rounded border border-border-strong bg-background px-3 text-sm';

export default function FollowUpsPage() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [filter, setFilter] = useState<(typeof FILTERS)[number]['value']>('pending');
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);

  const active = FILTERS.find((option) => option.value === filter) ?? FILTERS[0];

  const { data, isLoading } = useQuery({
    queryKey: ['follow-ups', filter, page],
    queryFn: async () => {
      const { data: list } = await api.get<Paginated<FollowUp>>('/crm/follow-ups/', {
        params: { page, page_size: PAGE_SIZE, ordering: 'due_at', ...active.params },
      });
      return list;
    },
    placeholderData: (previous) => previous,
  });

  const update = useMutation({
    mutationFn: ({ id, body }: { id: number; body: Partial<FollowUp> }) =>
      api.patch(`/crm/follow-ups/${id}/`, body),
    onSuccess: (_response, { body }) => {
      queryClient.invalidateQueries({ queryKey: ['follow-ups'] });
      queryClient.invalidateQueries({ queryKey: ['lead'] });
      toast.success(body.status === 'done' ? 'اكتملت المتابعة' : 'أُجّلت المتابعة');
    },
    onError: (error) => toast.error(toApiError(error).detail),
  });

  return (
    <div>
      <header className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-h2 font-semibold">المتابعات</h1>
          <p className="mt-1 text-sm text-muted">
            مواعيد المتابعة القادمة والمتأخرة. تصلك تذكيرات قبل الموعد بيوم.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setCreating((value) => !value)}
          aria-expanded={creating}
          className="inline-flex min-h-11 items-center gap-2 rounded bg-primary px-4 text-sm text-primary-foreground"
        >
          <Plus className="size-4" aria-hidden="true" />
          متابعة جديدة
        </button>
      </header>

      {creating ? <NewFollowUpForm onDone={() => setCreating(false)} /> : null}

      <div className="mb-4 flex flex-wrap gap-1">
        {FILTERS.map((option) => (
          <button
            key={option.value}
            type="button"
            onClick={() => {
              setFilter(option.value);
              setPage(1);
            }}
            aria-pressed={filter === option.value}
            className={cn(
              'min-h-10 rounded-full border px-4 text-sm',
              filter === option.value
                ? 'border-primary bg-primary text-primary-foreground'
                : 'border-border text-muted hover:bg-surface-hover',
            )}
          >
            {option.label}
          </button>
        ))}
      </div>

      {isLoading ? (
        <ListSkeleton />
      ) : data?.results.length ? (
        <>
          <ul className="space-y-2">
            {data.results.map((followUp) => (
              <li
                key={followUp.id}
                className={cn(
                  'flex flex-wrap items-center gap-3 rounded-lg border bg-surface p-3',
                  followUp.is_overdue ? 'border-danger/40' : 'border-border',
                )}
              >
                <CalendarClock
                  className={cn(
                    'size-5 shrink-0',
                    followUp.is_overdue ? 'text-danger' : 'text-muted',
                  )}
                  aria-hidden="true"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">{followUp.title}</p>
                  <p className="text-xs text-muted">
                    <TargetLink followUp={followUp} /> —{' '}
                    <span className="num">{crmDateTime(followUp.due_at)}</span>
                    {followUp.is_overdue ? <span className="ms-2 text-danger">متأخرة</span> : null}
                  </p>
                </div>
                {followUp.status === 'pending' ? (
                  <div className="flex flex-wrap gap-1">
                    {/* التأجيل يبدأ من الآن إن كان الموعد قد فات (shiftDate) */}
                    <button
                      type="button"
                      onClick={() =>
                        update.mutate({
                          id: followUp.id,
                          body: { due_at: shiftDate(followUp.due_at, 1) },
                        })
                      }
                      className="min-h-10 rounded border border-border px-3 text-xs hover:bg-surface-hover"
                    >
                      تأجيل يومًا
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        update.mutate({
                          id: followUp.id,
                          body: { due_at: shiftDate(followUp.due_at, 7) },
                        })
                      }
                      className="min-h-10 rounded border border-border px-3 text-xs hover:bg-surface-hover"
                    >
                      تأجيل أسبوعًا
                    </button>
                    <button
                      type="button"
                      onClick={() => update.mutate({ id: followUp.id, body: { status: 'done' } })}
                      className="inline-flex min-h-10 items-center gap-1.5 rounded border border-border px-3 text-sm hover:bg-surface-hover"
                    >
                      <Check className="size-4" aria-hidden="true" />
                      إنجاز
                    </button>
                  </div>
                ) : (
                  <span className="text-xs text-muted">{followUp.status_display}</span>
                )}
              </li>
            ))}
          </ul>
          <Pagination
            page={data.current_page ?? page}
            totalPages={data.total_pages ?? 1}
            count={data.count ?? 0}
            onPageChange={setPage}
          />
        </>
      ) : (
        <div className="rounded-lg border border-dashed border-border py-16 text-center">
          <CalendarClock className="mx-auto mb-3 size-8 text-muted" aria-hidden="true" />
          <p className="text-muted">لا مواعيد متابعة في هذا النطاق.</p>
        </div>
      )}
    </div>
  );
}

/** اسم الهدف رابطًا: العميل المحتمل يُفتح درجه مباشرة، والعميل في قائمته. */
function TargetLink({ followUp }: { followUp: FollowUp }) {
  const name = followUp.target_name || '—';
  if (followUp.lead) {
    return (
      <Link
        href={`/dashboard/crm/leads?open=${followUp.lead}`}
        className="text-primary hover:underline"
      >
        {name}
      </Link>
    );
  }
  if (followUp.client) {
    return (
      <Link
        href={`/dashboard/crm/clients?open=${followUp.client}`}
        className="text-primary hover:underline"
      >
        {name}
      </Link>
    );
  }
  return <>{name}</>;
}

/**
 * إنشاء متابعة من هذه الصفحة: كانت تُنشأ فقط من درج العميل المحتمل.
 * الخادم يشترط هدفًا (عميلًا محتملًا أو عميلًا)، فاختيار العميل المحتمل إلزامي.
 */
function NewFollowUpForm({ onDone }: { onDone: () => void }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [leadSearch, setLeadSearch] = useState('');
  const debouncedLead = useDebounced(leadSearch.trim());
  const [leadId, setLeadId] = useState('');
  const [title, setTitle] = useState('');
  const [dueAt, setDueAt] = useState('');

  const leads = useQuery({
    queryKey: ['leads', 'options', debouncedLead],
    queryFn: async () => {
      const { data } = await api.get<Paginated<LeadOption>>('/leads/', {
        params: { page_size: 20, ...(debouncedLead ? { search: debouncedLead } : {}) },
      });
      return data.results;
    },
  });

  const create = useMutation({
    mutationFn: () =>
      api.post('/crm/follow-ups/', {
        lead: Number(leadId),
        title: title.trim(),
        due_at: fromLocalInput(dueAt),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['follow-ups'] });
      queryClient.invalidateQueries({ queryKey: ['lead'] });
      toast.success('أُضيفت المتابعة');
      onDone();
    },
    onError: (error) => toast.error(toApiError(error).detail),
  });

  const ready = Boolean(leadId && title.trim() && fromLocalInput(dueAt));

  function submit(event: FormEvent) {
    event.preventDefault();
    if (ready) create.mutate();
  }

  return (
    <form
      onSubmit={submit}
      aria-label="متابعة جديدة"
      className="mb-6 grid gap-3 rounded-lg border border-border bg-surface p-4 sm:grid-cols-2"
    >
      <label className="block text-sm">
        <span className="mb-1 block text-muted">بحث عن عميل محتمل</span>
        <input
          type="search"
          value={leadSearch}
          onChange={(event) => setLeadSearch(event.target.value)}
          placeholder="الاسم أو البريد أو الهاتف"
          className={inputClass}
        />
      </label>
      <label className="block text-sm">
        <span className="mb-1 block text-muted">العميل المحتمل</span>
        <select
          required
          value={leadId}
          onChange={(event) => setLeadId(event.target.value)}
          className={inputClass}
        >
          <option value="">{leads.isLoading ? 'جارٍ التحميل…' : 'اختر'}</option>
          {leads.data?.map((lead) => (
            <option key={lead.id} value={lead.id}>
              {lead.name || '—'}
              {lead.company ? ` — ${lead.company}` : ''}
            </option>
          ))}
        </select>
      </label>
      <label className="block text-sm">
        <span className="mb-1 block text-muted">العنوان</span>
        <input
          required
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          maxLength={200}
          className={inputClass}
        />
      </label>
      <label className="block text-sm">
        <span className="mb-1 block text-muted">الموعد</span>
        <input
          required
          type="datetime-local"
          value={dueAt}
          onChange={(event) => setDueAt(event.target.value)}
          className={cn(inputClass, 'num')}
        />
      </label>
      <div className="flex gap-2 sm:col-span-2">
        <button
          type="submit"
          disabled={!ready || create.isPending}
          className="min-h-11 rounded bg-primary px-4 text-sm text-primary-foreground disabled:opacity-50"
        >
          {create.isPending ? 'جارٍ الحفظ…' : 'حفظ'}
        </button>
        <button
          type="button"
          onClick={onDone}
          className="min-h-11 rounded border border-border px-4 text-sm hover:bg-surface-hover"
        >
          إلغاء
        </button>
      </div>
    </form>
  );
}
