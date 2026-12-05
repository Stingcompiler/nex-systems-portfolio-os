'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Search, Users } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';

import { useToast } from '@/contexts/ToastContext';
import { ContactLinks, FollowUps, Interactions, Notes } from '@/features/dashboard/crm/lead-detail';
import { crmDate } from '@/features/dashboard/crm/shared';
import { Drawer } from '@/features/dashboard/drawer';
import { ListSkeleton } from '@/features/dashboard/list-skeleton';
import { Pagination } from '@/features/dashboard/pagination';
import { useDebounced } from '@/features/dashboard/use-debounced';
import { api, toApiError } from '@/lib/api/client';
import type { Paginated } from '@/lib/api/types';

interface Client {
  id: number;
  lead_id: number | null;
  lead_name: string;
  name: string;
  company: string;
  email: string;
  phone: string;
  whatsapp: string;
  country: string;
  city: string;
  notes: string;
  client_since: string;
  is_active: boolean;
}

const PAGE_SIZE = 25;

export default function ClientsPage() {
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounced(search.trim());
  const [page, setPage] = useState(1);
  // ?open=<id> يفتح درج العميل: رابط «عرض العميل» في درج العميل المحتمل يصل إليه
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const [selectedId, setSelectedId] = useState<number | null>(() => {
    const open = Number(searchParams.get('open'));
    return Number.isInteger(open) && open > 0 ? open : null;
  });

  function closeDrawer() {
    setSelectedId(null);
    if (searchParams.has('open')) router.replace(pathname, { scroll: false });
  }

  const { data, isLoading } = useQuery({
    queryKey: ['clients', debouncedSearch, page],
    queryFn: async () => {
      const { data: list } = await api.get<Paginated<Client>>('/clients/', {
        params: {
          page,
          page_size: PAGE_SIZE,
          ...(debouncedSearch ? { search: debouncedSearch } : {}),
        },
      });
      return list;
    },
    placeholderData: (previous) => previous,
  });

  return (
    <div>
      <header className="mb-6">
        <h1 className="text-h2 font-semibold">العملاء</h1>
        <p className="mt-1 text-sm text-muted">
          العملاء المتعاقدون — يظهرون هنا عند تحويل عميل محتمل.
        </p>
      </header>

      <div className="relative mb-4 max-w-sm">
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
          placeholder="بحث بالاسم أو الشركة أو البريد"
          aria-label="بحث في العملاء"
          className="min-h-11 w-full rounded border border-border-strong bg-background ps-9 pe-3 text-sm"
        />
      </div>

      {isLoading ? (
        <ListSkeleton />
      ) : data?.results.length ? (
        <>
          <div className="overflow-x-auto rounded-lg border border-border bg-surface">
            <table className="w-full min-w-[40rem] text-sm">
              <thead>
                <tr className="border-b border-border text-xs text-muted">
                  <th scope="col" className="px-4 py-3 text-start font-medium">
                    الاسم
                  </th>
                  <th scope="col" className="px-4 py-3 text-start font-medium">
                    الشركة
                  </th>
                  <th scope="col" className="px-4 py-3 text-start font-medium">
                    البريد
                  </th>
                  <th scope="col" className="px-4 py-3 text-start font-medium">
                    عميل منذ
                  </th>
                  <th scope="col" className="px-4 py-3 text-start font-medium">
                    الحالة
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.results.map((client) => (
                  <tr
                    key={client.id}
                    onClick={() => setSelectedId(client.id)}
                    className="cursor-pointer border-b border-border last:border-0 hover:bg-surface-hover/50"
                  >
                    <td className="px-4 py-3">
                      {/* زر في الخلية الأولى: فتح الدرج متاح بلوحة المفاتيح */}
                      <button
                        type="button"
                        onClick={(event) => {
                          event.stopPropagation();
                          setSelectedId(client.id);
                        }}
                        className="text-start font-medium hover:text-primary hover:underline"
                      >
                        {client.name || '—'}
                      </button>
                    </td>
                    <td className="px-4 py-3 text-muted">{client.company || '—'}</td>
                    <td className="px-4 py-3 text-muted" dir="ltr">
                      {client.email || '—'}
                    </td>
                    <td className="num px-4 py-3 text-muted">{crmDate(client.client_since)}</td>
                    <td className="px-4 py-3">
                      <ActiveBadge active={client.is_active} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination
            page={data.current_page ?? page}
            totalPages={data.total_pages ?? 1}
            count={data.count ?? 0}
            onPageChange={setPage}
          />
        </>
      ) : (
        <div className="rounded-lg border border-dashed border-border py-16 text-center">
          <Users className="mx-auto mb-3 size-8 text-muted" aria-hidden="true" />
          <p className="text-muted">
            {debouncedSearch
              ? 'لا نتائج مطابقة.'
              : 'لا عملاء بعد. حوّل عميلًا محتملًا مقبولًا ليظهر هنا.'}
          </p>
        </div>
      )}

      {selectedId ? <ClientDrawer clientId={selectedId} onClose={closeDrawer} /> : null}
    </div>
  );
}

function ActiveBadge({ active }: { active: boolean }) {
  return (
    <span
      className={
        active
          ? 'rounded-full bg-success/15 px-2 py-0.5 text-xs text-success'
          : 'rounded-full bg-surface-hover px-2 py-0.5 text-xs text-muted'
      }
    >
      {active ? 'نشط' : 'غير نشط'}
    </span>
  );
}

/**
 * درج العميل: كانت القائمة جدولًا للقراءة فقط بلا طريقة لرؤية تاريخ العميل
 * أو تسجيل تواصل معه. الأقسام نفسها المستعملة في درج العميل المحتمل.
 */
function ClientDrawer({ clientId, onClose }: { clientId: number; onClose: () => void }) {
  const queryClient = useQueryClient();
  const toast = useToast();

  const { data: client, isLoading } = useQuery({
    queryKey: ['client', clientId],
    queryFn: async () => (await api.get<Client>(`/clients/${clientId}/`)).data,
  });

  const [notes, setNotes] = useState('');
  useEffect(() => {
    if (client) setNotes(client.notes);
  }, [client]);

  const update = useMutation({
    mutationFn: (body: Partial<Client>) => api.patch(`/clients/${clientId}/`, body),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['client', clientId] });
      queryClient.invalidateQueries({ queryKey: ['clients'] });
      toast.success('حُفظ التعديل');
    },
    onError: (error) => toast.error(toApiError(error).detail),
  });

  const target = { kind: 'client' as const, id: clientId };

  return (
    <Drawer title={client?.name || 'العميل'} label="تفاصيل العميل" onClose={onClose}>
      {isLoading || !client ? (
        <ListSkeleton />
      ) : (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <ActiveBadge active={client.is_active} />
            <button
              type="button"
              disabled={update.isPending}
              onClick={() => update.mutate({ is_active: !client.is_active })}
              className="min-h-11 rounded border border-border px-3 text-sm hover:bg-surface-hover disabled:opacity-50"
            >
              {client.is_active ? 'تعليمه غير نشط' : 'تعليمه نشطًا'}
            </button>
          </div>

          <ContactLinks email={client.email} phone={client.phone} whatsapp={client.whatsapp} />

          <dl className="grid grid-cols-2 gap-3 text-sm">
            <Detail label="الشركة" value={client.company} />
            <Detail label="البريد" value={client.email} ltr />
            <Detail label="الهاتف" value={client.phone} ltr />
            <Detail label="واتساب" value={client.whatsapp} ltr />
            <Detail
              label="الدولة"
              value={[client.city, client.country].filter(Boolean).join('، ')}
            />
            <Detail label="عميل منذ" value={crmDate(client.client_since)} />
          </dl>

          {client.lead_id ? (
            <p className="text-sm">
              <span className="text-muted">أصله: </span>
              <Link
                href={`/dashboard/crm/leads?open=${client.lead_id}`}
                className="text-primary hover:underline"
              >
                العميل المحتمل {client.lead_name || ''}
              </Link>
            </p>
          ) : null}

          <form
            onSubmit={(event) => {
              event.preventDefault();
              update.mutate({ notes });
            }}
            className="space-y-2"
          >
            <label className="flex flex-col gap-1 text-sm">
              <span className="font-semibold">ملاحظات عامة</span>
              <textarea
                rows={3}
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                className="rounded border border-border-strong bg-background px-3 py-2 text-sm"
              />
            </label>
            <button
              type="submit"
              disabled={notes === client.notes || update.isPending}
              className="min-h-11 rounded bg-primary px-4 text-sm font-medium text-primary-foreground disabled:opacity-50"
            >
              حفظ الملاحظات
            </button>
          </form>

          <FollowUps target={target} />
          <Interactions target={target} />
          <Notes target={target} />
        </div>
      )}
    </Drawer>
  );
}

function Detail({ label, value, ltr = false }: { label: string; value: string; ltr?: boolean }) {
  return (
    <div>
      <dt className="text-muted">{label}</dt>
      <dd className="num text-start" dir={ltr ? 'ltr' : undefined}>
        {value || '—'}
      </dd>
    </div>
  );
}
