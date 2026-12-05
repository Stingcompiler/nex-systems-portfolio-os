'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, Mail, Search, TriangleAlert } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';

import { useToast } from '@/contexts/ToastContext';
import { ClientReplies, type ClientReply } from '@/features/dashboard/crm/client-replies';
import { CONTACT_STATUSES, crmDateTime, telHref } from '@/features/dashboard/crm/shared';
import { ListSkeleton } from '@/features/dashboard/list-skeleton';
import { Pagination } from '@/features/dashboard/pagination';
import { useDebounced } from '@/features/dashboard/use-debounced';
import { api, toApiError } from '@/lib/api/client';
import type { Paginated } from '@/lib/api/types';
import { cn } from '@/lib/utils/cn';

interface Message {
  id: number;
  reference_code: string | null;
  language: string;
  tracking_token: string | null;
  replies: ClientReply[];
  name: string;
  email: string;
  phone: string;
  subject: string;
  message: string;
  status: string;
  status_display: string;
  created_at: string;
}

const PAGE_SIZE = 20;

export default function MessagesPage() {
  const queryClient = useQueryClient();
  const toast = useToast();
  // «الجديدة» افتراضيًا: الصندوق للفرز، والمؤرشف كان يملأ القائمة
  const [statusFilter, setStatusFilter] = useState('new');
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounced(search.trim());
  const [page, setPage] = useState(1);
  const [replyingTo, setReplyingTo] = useState<number | null>(null);
  const [selected, setSelected] = useState<Set<number>>(new Set());

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['contact-messages', statusFilter, debouncedSearch, page],
    queryFn: async () => {
      const { data: list } = await api.get<Paginated<Message>>('/contact-messages/', {
        params: {
          page,
          page_size: PAGE_SIZE,
          ...(statusFilter ? { status: statusFilter } : {}),
          ...(debouncedSearch ? { search: debouncedSearch } : {}),
        },
      });
      return list;
    },
    placeholderData: (previous) => previous,
  });

  function resetPaging() {
    setPage(1);
    setSelected(new Set());
  }

  function invalidate() {
    queryClient.invalidateQueries({ queryKey: ['contact-messages'] });
    queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
  }

  const updateStatus = useMutation({
    mutationFn: ({ id, status }: { id: number; status: string }) =>
      api.patch(`/contact-messages/${id}/`, { status }),
    onSuccess: invalidate,
    onError: (error) => toast.error(toApiError(error).detail),
  });

  /**
   * إجراء جماعي: طلب PATCH لكل رسالة محددة (لا نقطة جماعية في الخادم).
   * allSettled حتى لا يُلغي فشلُ رسالة واحدة الباقي، ويُبلَّغ بعدد ما فشل.
   */
  const bulk = useMutation({
    mutationFn: async (status: string) => {
      const ids = Array.from(selected);
      const results = await Promise.allSettled(
        ids.map((id) => api.patch(`/contact-messages/${id}/`, { status })),
      );
      return results.filter((result) => result.status === 'rejected').length;
    },
    onSuccess: (failed) => {
      setSelected(new Set());
      invalidate();
      if (failed) toast.error(`تعذّر تحديث ${failed} من الرسائل`);
      else toast.success('حُدّثت الرسائل');
    },
    onError: (error) => toast.error(toApiError(error).detail),
  });

  const results = data?.results ?? [];
  const allSelected = results.length > 0 && results.every((message) => selected.has(message.id));

  function toggle(id: number) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return (
    <div>
      <header className="mb-6">
        <h1 className="text-h2 font-semibold">رسائل التواصل</h1>
        <p className="mt-1 text-sm text-muted">الرسائل الواردة من نموذج التواصل.</p>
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
              resetPaging();
            }}
            placeholder="بحث بالاسم أو البريد أو الهاتف أو النص"
            aria-label="بحث في الرسائل"
            className="min-h-11 w-full rounded border border-border-strong bg-background ps-9 pe-3 text-sm"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(event) => {
            setStatusFilter(event.target.value);
            resetPaging();
          }}
          aria-label="تصفية بالحالة"
          className="min-h-11 rounded border border-border-strong bg-background px-3 text-sm"
        >
          <option value="">كل الحالات</option>
          {CONTACT_STATUSES.map((status) => (
            <option key={status.value} value={status.value}>
              {status.label}
            </option>
          ))}
        </select>
      </div>

      {results.length ? (
        <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
          <label className="inline-flex min-h-10 cursor-pointer items-center gap-2 px-1">
            <input
              type="checkbox"
              checked={allSelected}
              onChange={() =>
                setSelected(allSelected ? new Set() : new Set(results.map((item) => item.id)))
              }
              className="size-4"
            />
            تحديد الكل في الصفحة
          </label>
          {selected.size ? (
            <>
              <span className="text-muted">
                المحدد: <span className="num">{selected.size}</span>
              </span>
              <button
                type="button"
                disabled={bulk.isPending}
                onClick={() => bulk.mutate('read')}
                className="min-h-10 rounded border border-border px-3 hover:bg-surface-hover disabled:opacity-50"
              >
                تعليمها مقروءة
              </button>
              <button
                type="button"
                disabled={bulk.isPending}
                onClick={() => bulk.mutate('archived')}
                className="min-h-10 rounded border border-border px-3 hover:bg-surface-hover disabled:opacity-50"
              >
                أرشفتها
              </button>
            </>
          ) : null}
        </div>
      ) : null}

      {isLoading ? (
        <ListSkeleton />
      ) : isError ? (
        <div
          role="alert"
          className="rounded-xl border border-danger/30 bg-danger-soft p-8 text-center"
        >
          <TriangleAlert className="mx-auto mb-3 size-8 text-danger" aria-hidden="true" />
          <p className="mb-4">{toApiError(error).detail}</p>
          <button
            type="button"
            onClick={() => refetch()}
            className="inline-flex min-h-11 items-center rounded-lg border border-border px-4 text-sm hover:bg-surface-hover"
          >
            إعادة المحاولة
          </button>
        </div>
      ) : results.length ? (
        <>
          <ul className="space-y-3">
            {results.map((message) => (
              <li
                key={message.id}
                className={cn(
                  'rounded-lg border border-border bg-surface p-4',
                  message.status === 'new' && 'border-primary/30 bg-primary/[0.03]',
                )}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <input
                      type="checkbox"
                      checked={selected.has(message.id)}
                      onChange={() => toggle(message.id)}
                      aria-label={`تحديد رسالة ${message.name || 'زائر'}`}
                      className="mt-1 size-4"
                    />
                    <div>
                      <p className="font-medium">
                        <Link
                          href={`/dashboard/crm/messages/${message.id}`}
                          className="hover:text-primary hover:underline"
                        >
                          {message.name || 'زائر'}
                        </Link>
                        <span className="ms-2 text-sm font-normal text-muted" dir="ltr">
                          {message.email}
                        </span>
                      </p>
                      <p className="mt-0.5 text-sm text-muted">
                        {message.reference_code ? (
                          <span dir="ltr" className="num">
                            {message.reference_code}
                          </span>
                        ) : null}
                        {message.reference_code && message.subject ? ' · ' : null}
                        {message.subject}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <time className="num text-xs text-muted">
                      {crmDateTime(message.created_at)}
                    </time>
                    <select
                      value={message.status}
                      onChange={(event) =>
                        updateStatus.mutate({ id: message.id, status: event.target.value })
                      }
                      aria-label="الحالة"
                      className="min-h-9 rounded border border-border-strong bg-background px-2 text-xs"
                    >
                      {CONTACT_STATUSES.map((status) => (
                        <option key={status.value} value={status.value}>
                          {status.label}
                        </option>
                      ))}
                    </select>
                    {message.status !== 'archived' ? (
                      <button
                        type="button"
                        onClick={() => updateStatus.mutate({ id: message.id, status: 'archived' })}
                        aria-label={`أرشفة رسالة ${message.name || 'زائر'}`}
                        title="أرشفة"
                        className="inline-flex size-9 items-center justify-center rounded border border-border text-muted hover:bg-surface-hover"
                      >
                        <Archive className="size-4" aria-hidden="true" />
                      </button>
                    ) : null}
                  </div>
                </div>
                <p className="mt-3 whitespace-pre-wrap text-sm">{message.message}</p>
                <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
                  <button
                    type="button"
                    onClick={() => setReplyingTo(replyingTo === message.id ? null : message.id)}
                    aria-expanded={replyingTo === message.id}
                    className="font-medium text-primary hover:underline"
                  >
                    {message.replies.length
                      ? `الردود (${message.replies.length})`
                      : 'الرد على العميل'}
                  </button>
                  {message.email ? (
                    <a
                      href={`mailto:${message.email}`}
                      className="text-muted hover:text-foreground"
                    >
                      مراسلة بالبريد
                    </a>
                  ) : null}
                  {message.phone ? (
                    // المسافات والشرطات في الرقم تكسر tel: في بعض الهواتف
                    <a
                      href={telHref(message.phone)}
                      dir="ltr"
                      className="num text-muted hover:text-foreground"
                    >
                      {message.phone}
                    </a>
                  ) : null}
                </div>
                {replyingTo === message.id ? (
                  <ClientReplies
                    className="mt-4"
                    endpoint={`/contact-messages/${message.id}`}
                    replies={message.replies}
                    trackingToken={message.tracking_token}
                    language={message.language}
                    hasEmail={Boolean(message.email)}
                    invalidate={[['contact-messages'], ['dashboard-summary']]}
                  />
                ) : null}
              </li>
            ))}
          </ul>
          <Pagination
            page={data?.current_page ?? page}
            totalPages={data?.total_pages ?? 1}
            count={data?.count ?? 0}
            onPageChange={(next) => {
              setPage(next);
              setSelected(new Set());
            }}
          />
        </>
      ) : (
        <div className="rounded-lg border border-dashed border-border py-16 text-center">
          <Mail className="mx-auto mb-3 size-8 text-muted" aria-hidden="true" />
          <p className="text-muted">
            {debouncedSearch || statusFilter ? 'لا رسائل مطابقة.' : 'لا رسائل بعد.'}
          </p>
        </div>
      )}
    </div>
  );
}
