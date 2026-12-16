'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CalendarClock,
  Mail,
  MessageCircle,
  MessageSquarePlus,
  Phone,
  Save,
  UserCheck,
} from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';

import { useToast } from '@/contexts/ToastContext';
import {
  crmDateTime,
  fromLocalInput,
  INTERACTION_TYPES,
  LEAD_STATUSES,
  PRIORITIES,
  telHref,
  toLocalInput,
} from '@/features/dashboard/crm/shared';
import { Drawer } from '@/features/dashboard/drawer';
import { ListSkeleton } from '@/features/dashboard/list-skeleton';
import { api, toApiError } from '@/lib/api/client';
import { whatsappLink } from '@/lib/utils/format';

interface LeadDetail {
  id: number;
  name: string;
  company: string;
  email: string;
  phone: string;
  whatsapp: string;
  status: string;
  priority: string;
  expected_budget: string;
  notes: string;
  owner: number | null;
  next_follow_up_at: string | null;
  has_client: boolean;
  client_id: number | null;
  first_contact_at: string | null;
  last_contact_at: string | null;
  requests: { id: number; reference_code: string; created_at: string }[];
  messages: { id: number; subject: string; created_at: string }[];
}

interface Note {
  id: number;
  content: string;
  created_by_name: string;
  created_at: string;
}

interface Interaction {
  id: number;
  type: string;
  type_display: string;
  direction: string;
  summary: string;
  occurred_at: string;
}

interface FollowUp {
  id: number;
  title: string;
  due_at: string | null;
  is_overdue: boolean;
}

interface Assignee {
  id: number;
  name: string;
}

/** الحقول القابلة للتعديل في الدرج — تُرسل معًا بزر «حفظ». */
type EditableFields = Pick<
  LeadDetail,
  | 'name'
  | 'company'
  | 'email'
  | 'phone'
  | 'whatsapp'
  | 'expected_budget'
  | 'notes'
  | 'owner'
  | 'next_follow_up_at'
>;

function editableFrom(lead: LeadDetail): EditableFields {
  return {
    name: lead.name,
    company: lead.company,
    email: lead.email,
    phone: lead.phone,
    whatsapp: lead.whatsapp,
    expected_budget: lead.expected_budget,
    notes: lead.notes,
    owner: lead.owner,
    next_follow_up_at: lead.next_follow_up_at,
  };
}

const INPUT =
  'min-h-11 w-full rounded border border-border-strong bg-background px-3 text-sm focus-visible:ring-2 focus-visible:ring-ring';

/** يُصدَّر لصفحة العملاء أيضًا: نفس الطلب يجلب أعضاء الفريق. */
export function useAssignees() {
  return useQuery({
    queryKey: ['lead-assignees'],
    queryFn: async () => (await api.get<Assignee[]>('/leads/assignees/')).data,
    staleTime: 5 * 60_000,
  });
}

/**
 * درج العميل المحتمل: كل ما يلزم للعمل عليه دون مغادرة القائمة — تعديل
 * بياناته، الاتصال به بنقرة، جدولة متابعة، تسجيل تواصل، ومن أين جاء.
 */
export function LeadDetailDrawer({ leadId, onClose }: { leadId: number; onClose: () => void }) {
  const queryClient = useQueryClient();
  const toast = useToast();

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['leads'] });
    queryClient.invalidateQueries({ queryKey: ['lead', leadId] });
  };

  const { data: lead, isLoading } = useQuery({
    queryKey: ['lead', leadId],
    queryFn: async () => (await api.get<LeadDetail>(`/leads/${leadId}/`)).data,
  });

  const updateField = useMutation({
    mutationFn: (payload: Partial<LeadDetail>) => api.patch(`/leads/${leadId}/`, payload),
    onSuccess: invalidate,
    onError: (error) => toast.error(toApiError(error).detail),
  });

  const convert = useMutation({
    mutationFn: () => api.post<{ id: number }>(`/leads/${leadId}/convert/`),
    onSuccess: () => {
      invalidate();
      queryClient.invalidateQueries({ queryKey: ['clients'] });
      toast.success('حُوّل إلى عميل');
    },
    onError: (error) => toast.error(toApiError(error).detail),
  });

  return (
    <Drawer title={lead?.name || '…'} label="تفاصيل العميل المحتمل" onClose={onClose}>
      {isLoading || !lead ? (
        <ListSkeleton rows={4} />
      ) : (
        <div className="space-y-7">
          {/* الحالة والأولوية والتحويل */}
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={lead.status}
              onChange={(event) => updateField.mutate({ status: event.target.value })}
              aria-label="الحالة"
              className="min-h-11 rounded border border-border-strong bg-background px-3 text-sm"
            >
              {LEAD_STATUSES.map((status) => (
                <option key={status.value} value={status.value}>
                  {status.label}
                </option>
              ))}
            </select>
            <select
              value={lead.priority}
              onChange={(event) => updateField.mutate({ priority: event.target.value })}
              aria-label="الأولوية"
              className="min-h-11 rounded border border-border-strong bg-background px-3 text-sm"
            >
              {PRIORITIES.map((priority) => (
                <option key={priority.value} value={priority.value}>
                  {priority.label}
                </option>
              ))}
            </select>

            {!lead.has_client ? (
              <button
                type="button"
                onClick={() => convert.mutate()}
                disabled={convert.isPending}
                className="inline-flex min-h-11 items-center gap-2 rounded bg-success px-4 text-sm font-medium text-success-foreground disabled:opacity-60"
              >
                <UserCheck className="size-4" aria-hidden="true" />
                تحويل إلى عميل
              </button>
            ) : (
              // بعد التحويل: رابط إلى ملف العميل لا شارة صامتة
              <Link
                href={
                  lead.client_id
                    ? `/dashboard/crm/clients?open=${lead.client_id}`
                    : '/dashboard/crm/clients'
                }
                className="inline-flex min-h-11 items-center gap-1.5 rounded bg-success/15 px-3 text-sm font-medium text-success hover:underline"
              >
                <UserCheck className="size-4" aria-hidden="true" />
                صار عميلًا — افتح ملفه
              </Link>
            )}
          </div>

          <ContactLinks email={lead.email} phone={lead.phone} whatsapp={lead.whatsapp} />

          <Origin lead={lead} />

          <LeadForm key={lead.id} lead={lead} onSaved={invalidate} />

          <dl className="grid grid-cols-2 gap-3 text-sm">
            <Detail label="أول تواصل" value={crmDateTime(lead.first_contact_at)} />
            <Detail label="آخر تواصل" value={crmDateTime(lead.last_contact_at)} />
          </dl>

          <FollowUps target={{ kind: 'lead', id: lead.id }} />
          <Interactions target={{ kind: 'lead', id: lead.id }} onLogged={invalidate} />
          <Notes target={{ kind: 'lead', id: lead.id }} />
        </div>
      )}
    </Drawer>
  );
}

/**
 * هدف أقسام المتابعات والتواصل والملاحظات: عميل محتمل أو عميل. الخادم يقبل
 * الحقلين lead وclient بنفس الشكل، فتُستعمل الأقسام نفسها في درج العميل.
 */
export type CrmTarget = { kind: 'lead' | 'client'; id: number };

/** اتصال بنقرة: بريد، هاتف، واتساب — بلا نسخ ولصق. */
export function ContactLinks({
  email,
  phone,
  whatsapp,
}: {
  email: string;
  phone: string;
  whatsapp: string;
}) {
  const chat = whatsappLink(whatsapp || phone, '');
  const links = [
    email ? { href: `mailto:${email}`, label: 'بريد', icon: Mail, external: false } : null,
    phone ? { href: telHref(phone), label: 'اتصال', icon: Phone, external: false } : null,
    chat ? { href: chat, label: 'واتساب', icon: MessageCircle, external: true } : null,
  ].filter((link): link is NonNullable<typeof link> => Boolean(link));

  if (!links.length) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {links.map((link) => (
        <a
          key={link.label}
          href={link.href}
          {...(link.external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
          className="inline-flex min-h-11 items-center gap-2 rounded border border-border px-3 text-sm hover:bg-surface-hover"
        >
          <link.icon className="size-4" aria-hidden="true" />
          {link.label}
        </a>
      ))}
    </div>
  );
}

function Origin({ lead }: { lead: LeadDetail }) {
  if (!lead.requests.length && !lead.messages.length) return null;
  return (
    <section>
      <h3 className="mb-2 text-sm font-semibold">من أين جاء</h3>
      <ul className="space-y-1 text-sm">
        {lead.requests.map((item) => (
          <li key={`r-${item.id}`}>
            <Link
              href={`/dashboard/crm/requests/${item.id}`}
              className="inline-flex min-h-9 items-center gap-2 text-primary hover:underline"
            >
              طلب مشروع <span className="num">{item.reference_code}</span>
              <span className="text-xs text-muted">{crmDateTime(item.created_at)}</span>
            </Link>
          </li>
        ))}
        {lead.messages.map((item) => (
          <li key={`m-${item.id}`}>
            <Link
              href={`/dashboard/crm/messages/${item.id}`}
              className="inline-flex min-h-9 items-center gap-2 text-primary hover:underline"
            >
              رسالة: {item.subject || 'بلا موضوع'}
              <span className="text-xs text-muted">{crmDateTime(item.created_at)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function LeadForm({ lead, onSaved }: { lead: LeadDetail; onSaved: () => void }) {
  const toast = useToast();
  const { data: assignees = [] } = useAssignees();
  const [values, setValues] = useState<EditableFields>(() => editableFrom(lead));
  const [errors, setErrors] = useState<Record<string, string>>({});

  // البيانات تتغير من خارج النموذج (تسجيل تواصل يحدّث التواريخ): ما لم يُعدَّل يتبعها
  const [baseline, setBaseline] = useState(() => editableFrom(lead));
  const dirty = JSON.stringify(values) !== JSON.stringify(baseline);
  useEffect(() => {
    const fresh = editableFrom(lead);
    if (!dirty) setValues(fresh);
    setBaseline(fresh);
  }, [lead]);

  const save = useMutation({
    mutationFn: () => api.patch(`/leads/${lead.id}/`, values),
    onSuccess: () => {
      setErrors({});
      onSaved();
      toast.success('حُفظت البيانات');
    },
    onError: (error) => {
      const payload = toApiError(error);
      const fieldErrors: Record<string, string> = {};
      for (const [key, value] of Object.entries(payload.errors ?? {})) {
        fieldErrors[key] = Array.isArray(value) ? String(value[0]) : String(value);
      }
      setErrors(fieldErrors);
      toast.error(payload.detail);
    },
  });

  function set<K extends keyof EditableFields>(key: K, value: EditableFields[K]) {
    setValues((current) => ({ ...current, [key]: value }));
  }

  const text = (key: keyof EditableFields, label: string, type = 'text', ltr = false) => (
    <label className="flex flex-col gap-1 text-sm">
      <span className="text-muted">{label}</span>
      <input
        type={type}
        dir={ltr ? 'ltr' : undefined}
        value={String(values[key] ?? '')}
        onChange={(event) => set(key, event.target.value as never)}
        aria-invalid={Boolean(errors[key])}
        className={`${INPUT} ${ltr ? 'text-start' : ''}`}
      />
      {errors[key] ? <span className="text-xs text-danger">{errors[key]}</span> : null}
    </label>
  );

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate();
      }}
      className="space-y-3"
    >
      <h3 className="text-sm font-semibold">البيانات</h3>
      <div className="grid gap-3 sm:grid-cols-2">
        {text('name', 'الاسم')}
        {text('company', 'الشركة')}
        {text('email', 'البريد', 'email', true)}
        {text('phone', 'الهاتف', 'tel', true)}
        {text('whatsapp', 'واتساب', 'tel', true)}
        {text('expected_budget', 'الميزانية المتوقعة')}
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-muted">المسؤول</span>
          <select
            value={values.owner ?? ''}
            onChange={(event) =>
              set('owner', event.target.value ? Number(event.target.value) : null)
            }
            className={INPUT}
          >
            <option value="">— بلا مسؤول —</option>
            {assignees.map((user) => (
              <option key={user.id} value={user.id}>
                {user.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-muted">موعد المتابعة القادم</span>
          <input
            type="datetime-local"
            dir="ltr"
            value={toLocalInput(values.next_follow_up_at)}
            onChange={(event) => set('next_follow_up_at', fromLocalInput(event.target.value))}
            className={`${INPUT} text-start`}
          />
        </label>
      </div>
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-muted">ملاحظات عامة</span>
        <textarea
          rows={3}
          value={values.notes}
          onChange={(event) => set('notes', event.target.value)}
          className={`${INPUT} py-2`}
        />
      </label>
      <div className="flex items-center gap-3">
        <button
          type="submit"
          disabled={!dirty || save.isPending}
          className="inline-flex min-h-11 items-center gap-2 rounded bg-primary px-4 text-sm font-medium text-primary-foreground disabled:opacity-50"
        >
          <Save className="size-4" aria-hidden="true" />
          حفظ البيانات
        </button>
        {dirty ? (
          <button
            type="button"
            onClick={() => {
              setValues(baseline);
              setErrors({});
            }}
            className="min-h-11 px-2 text-sm text-muted hover:text-foreground"
          >
            تراجع
          </button>
        ) : null}
      </div>
    </form>
  );
}

export function FollowUps({ target }: { target: CrmTarget }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [title, setTitle] = useState('');
  const [dueAt, setDueAt] = useState('');

  const { data: items = [] } = useQuery({
    queryKey: [target.kind, target.id, 'follow-ups'],
    queryFn: async () => {
      const { data } = await api.get<{ results: FollowUp[] }>('/crm/follow-ups/', {
        params: { [target.kind]: target.id, status: 'pending', page_size: 20 },
      });
      return data.results;
    },
  });

  const create = useMutation({
    mutationFn: () =>
      api.post('/crm/follow-ups/', {
        [target.kind]: target.id,
        title: title.trim(),
        due_at: fromLocalInput(dueAt),
      }),
    onSuccess: () => {
      setTitle('');
      setDueAt('');
      queryClient.invalidateQueries({ queryKey: [target.kind, target.id, 'follow-ups'] });
      queryClient.invalidateQueries({ queryKey: ['follow-ups'] });
      toast.success('جُدولت المتابعة');
    },
    onError: (error) => toast.error(toApiError(error).detail),
  });

  return (
    <section>
      <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold">
        <CalendarClock className="size-4" aria-hidden="true" />
        المتابعات القادمة
      </h3>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          create.mutate();
        }}
        className="mb-3 flex flex-wrap gap-2"
      >
        <input
          type="text"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="ماذا ستفعل؟ (اتصال، إرسال عرض…)"
          aria-label="عنوان المتابعة"
          className={`${INPUT} min-w-40 flex-1`}
        />
        <input
          type="datetime-local"
          dir="ltr"
          value={dueAt}
          onChange={(event) => setDueAt(event.target.value)}
          aria-label="موعد المتابعة"
          className="min-h-11 rounded border border-border-strong bg-background px-2 text-sm"
        />
        <button
          type="submit"
          disabled={!title.trim() || !dueAt || create.isPending}
          className="inline-flex min-h-11 items-center rounded bg-primary px-3 text-sm font-medium text-primary-foreground disabled:opacity-50"
        >
          جدولة
        </button>
      </form>
      <ul className="space-y-2">
        {items.map((item) => (
          <li
            key={item.id}
            className="flex items-center justify-between gap-2 rounded border border-border p-2 text-sm"
          >
            <span>{item.title || 'متابعة'}</span>
            <time className={`num text-xs ${item.is_overdue ? 'text-danger' : 'text-muted'}`}>
              {crmDateTime(item.due_at)}
            </time>
          </li>
        ))}
        {!items.length ? <li className="text-sm text-muted">لا متابعات مجدولة.</li> : null}
      </ul>
    </section>
  );
}

export function Interactions({ target, onLogged }: { target: CrmTarget; onLogged?: () => void }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [type, setType] = useState('call');
  const [direction, setDirection] = useState('outbound');
  const [summary, setSummary] = useState('');

  const { data: interactions = [] } = useQuery({
    queryKey: [target.kind, target.id, 'interactions'],
    queryFn: async () => {
      const { data } = await api.get<{ results: Interaction[] }>('/crm/interactions/', {
        params: { [target.kind]: target.id, page_size: 50 },
      });
      return data.results;
    },
  });

  const add = useMutation({
    mutationFn: () =>
      api.post('/crm/interactions/', { [target.kind]: target.id, type, direction, summary }),
    onSuccess: () => {
      setSummary('');
      queryClient.invalidateQueries({ queryKey: [target.kind, target.id, 'interactions'] });
      onLogged?.();
      toast.success('سُجّل التواصل');
    },
    onError: (error) => toast.error(toApiError(error).detail),
  });

  return (
    <section>
      <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold">
        <Phone className="size-4" aria-hidden="true" />
        سجل التواصل
      </h3>
      <div className="mb-3 flex flex-wrap gap-2">
        <select
          value={type}
          onChange={(event) => setType(event.target.value)}
          aria-label="نوع التواصل"
          className="min-h-11 rounded border border-border-strong bg-background px-2 text-sm"
        >
          {INTERACTION_TYPES.map((item) => (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          ))}
        </select>
        {/* كان كل تواصل يُسجَّل «صادرًا» حتى مكالمة العميل الواردة */}
        <select
          value={direction}
          onChange={(event) => setDirection(event.target.value)}
          aria-label="اتجاه التواصل"
          className="min-h-11 rounded border border-border-strong bg-background px-2 text-sm"
        >
          <option value="outbound">منّا إليه</option>
          <option value="inbound">منه إلينا</option>
        </select>
        <input
          type="text"
          value={summary}
          onChange={(event) => setSummary(event.target.value)}
          placeholder="ملخص التواصل"
          aria-label="ملخص التواصل"
          className={`${INPUT} min-w-40 flex-1`}
        />
        <button
          type="button"
          disabled={!summary.trim() || add.isPending}
          onClick={() => add.mutate()}
          className="inline-flex min-h-11 items-center rounded bg-primary px-3 text-sm font-medium text-primary-foreground disabled:opacity-50"
        >
          تسجيل
        </button>
      </div>
      <ul className="space-y-2">
        {interactions.map((item) => (
          <li key={item.id} className="rounded border border-border p-2 text-sm">
            <div className="flex items-center justify-between text-xs text-muted">
              <span>
                {item.type_display} · {item.direction === 'inbound' ? 'وارد' : 'صادر'}
              </span>
              <time className="num">{crmDateTime(item.occurred_at)}</time>
            </div>
            <p className="mt-1">{item.summary}</p>
          </li>
        ))}
        {!interactions.length ? <li className="text-sm text-muted">لا تواصل مسجَّل بعد.</li> : null}
      </ul>
    </section>
  );
}

export function Notes({ target }: { target: CrmTarget }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [text, setText] = useState('');

  const { data: notes = [] } = useQuery({
    queryKey: [target.kind, target.id, 'notes'],
    queryFn: async () => {
      const { data } = await api.get<{ results: Note[] }>('/crm/notes/', {
        params: { [target.kind]: target.id, page_size: 50 },
      });
      return data.results;
    },
  });

  const add = useMutation({
    mutationFn: () => api.post('/crm/notes/', { [target.kind]: target.id, content: text }),
    onSuccess: () => {
      setText('');
      queryClient.invalidateQueries({ queryKey: [target.kind, target.id, 'notes'] });
      toast.success('أُضيفت الملاحظة');
    },
    onError: (error) => toast.error(toApiError(error).detail),
  });

  return (
    <section>
      <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold">
        <MessageSquarePlus className="size-4" aria-hidden="true" />
        الملاحظات
      </h3>
      <div className="mb-3 flex gap-2">
        <input
          type="text"
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder="أضف ملاحظة"
          aria-label="ملاحظة جديدة"
          className={`${INPUT} flex-1`}
        />
        <button
          type="button"
          disabled={!text.trim() || add.isPending}
          onClick={() => add.mutate()}
          className="inline-flex min-h-11 items-center rounded bg-primary px-3 text-sm font-medium text-primary-foreground disabled:opacity-50"
        >
          إضافة
        </button>
      </div>
      <ul className="space-y-2">
        {notes.map((note) => (
          <li key={note.id} className="rounded border border-border p-2 text-sm">
            <p>{note.content}</p>
            <p className="mt-1 text-xs text-muted">
              {note.created_by_name} — <span className="num">{crmDateTime(note.created_at)}</span>
            </p>
          </li>
        ))}
        {!notes.length ? <li className="text-sm text-muted">لا ملاحظات بعد.</li> : null}
      </ul>
    </section>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-muted">{label}</dt>
      <dd className="num">{value || '—'}</dd>
    </div>
  );
}
