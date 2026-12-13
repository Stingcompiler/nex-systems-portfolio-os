'use client';

import { useQuery } from '@tanstack/react-query';
import {
  BarChart3,
  CalendarClock,
  Check,
  CircleDashed,
  Clock3,
  Mail,
  PenLine,
  Send,
  TriangleAlert,
  UserMinus,
} from 'lucide-react';
import Link from 'next/link';

import { ListSkeleton } from '@/features/dashboard/list-skeleton';
import { CountUp } from '@/components/ui/count-up';
import { Badge } from '@/components/ui/misc';
import { useAuth } from '@/contexts/AuthContext';
import { api, toApiError } from '@/lib/api/client';
import { cn } from '@/lib/utils/cn';

interface ChecklistItem {
  key: string;
  label: string;
  done: boolean;
  hint: string;
  /** أين يُصلح البند داخل اللوحة */
  href?: string;
}

interface CrmBlock {
  new_requests: number;
  new_requests_delta_pct: number;
  pending_requests: number;
  active_clients: number;
  new_clients_month: number;
  unanswered_messages: number;
  unanswered_oldest_days: number;
  weekly_requests: { date: string; value: number }[];
  /** المستحق اليوم والمتأخر، أقدمها أولًا (6 على الأكثر) */
  follow_ups_today: {
    id: number;
    title: string;
    target: string;
    due_at: string | null;
    overdue?: boolean;
    lead_id?: number | null;
    client_id?: number | null;
  }[];
  follow_ups_due_count?: number;
  follow_ups_overdue_count?: number;
  /** العملاء المحتملون المفتوحون حسب المرحلة وبترتيب المسار */
  lead_pipeline?: { status: string; label: string; count: number }[];
}

interface MyPostsBlock {
  site_published?: number;
  drafts: number;
  in_review: number;
  scheduled: number;
  published: number;
  recent: {
    id: number;
    slug: string;
    title: string;
    status: string;
    status_display: string;
    updated_at: string;
  }[];
}

interface MarketingBlock {
  active: number;
  pending: number;
  new_month: number;
  unsubscribed_month: number;
  drafts: number;
  scheduled: number;
  last_campaign: {
    id: number;
    subject_ar: string;
    sent_at: string | null;
    sent_count: number;
    open_count: number;
    click_count: number;
  } | null;
}

/**
 * الأقسام تصل بحسب صلاحيات المستخدم: الغائب منها لا يملك صاحبه صلاحيته،
 * فلا تُرسم بطاقة تقود إلى صفحة مرفوضة ولا يُعرض رقم لا يخصه.
 */
interface Summary {
  role: string;
  role_display: string;
  sections: string[];
  crm?: CrmBlock;
  community?: { pending_comments: number; reported_comments: number };
  my_posts?: MyPostsBlock;
  marketing?: MarketingBlock;
  analytics?: { views_month: number; visitors_month: number; views_delta_pct: number };
  site?: {
    services_published: number;
    projects_published: number;
    case_studies_published: number;
    media_files: number;
    checklist: ChecklistItem[];
    completion: number;
  };
  system?: {
    members: number;
    staff: number;
    unverified: number;
    unread_notifications: number;
    audit_events_today: number;
  };
}

function useSummary() {
  return useQuery({
    queryKey: ['dashboard-summary'],
    queryFn: async () => {
      const { data } = await api.get<Summary>('/dashboard/summary/');
      return data;
    },
  });
}

type Tone = 'success' | 'warning' | 'danger' | 'default';

// خلية في شريط مؤشرات: رقم تحت عنوانه، بلا بطاقة ولا أيقونة مصبوغة لكل رقم.
// الفصل بين الخلايا خط واحد (gap-px فوق خلفية الحد) فيلتف الشريط على الشاشات الضيقة
const CARD =
  'flex flex-col gap-2 bg-surface p-5 transition-colors duration-fast hover:bg-surface-hover';

function ActivityCard({
  label,
  value,
  delta,
  tone,
  href,
}: {
  label: string;
  value: number;
  delta?: string;
  tone?: Tone;
  /** يُقبل للتوافق مع المواضع القديمة ولا يُرسم: الأيقونة لا تضيف معنى لرقم معنون */
  icon?: unknown;
  href: string;
}) {
  return (
    <Link href={href} className={CARD}>
      <span className="text-sm text-muted">{label}</span>
      <p className="text-h1 font-bold leading-none">
        <span className="num inline">
          <CountUp value={value} />
        </span>
      </p>
      {delta ? (
        <Badge tone={tone ?? 'default'} className="self-start">
          {delta}
        </Badge>
      ) : null}
    </Link>
  );
}

/** رسم بياني بسيط بالأعمدة للطلبات الأسبوعية — CSS خالص، مدرك للاتجاه. */
function WeeklyChart({ series }: { series: CrmBlock['weekly_requests'] }) {
  const max = Math.max(1, ...series.map((point) => point.value));
  const dayFmt = new Intl.DateTimeFormat('ar', { weekday: 'short' });

  return (
    <section className="rounded-xl border border-border bg-surface p-5">
      <h2 className="mb-4 text-sm font-semibold">الطلبات الواردة — آخر 7 أيام</h2>
      {/* بلا items-end: الأعمدة تمتد بارتفاع الحاوية كي يكون لمسار العمود
          (flex-1) ارتفاع تُقاس منه النسبة — مع items-end كان صفرًا فلا يظهر عمود */}
      <div className="flex h-40 justify-between gap-2">
        {series.map((point) => {
          const height = Math.round((point.value / max) * 100);
          const day = dayFmt.format(new Date(point.date));
          return (
            <div key={point.date} className="flex flex-1 flex-col items-center gap-2">
              <div className="flex w-full flex-1 items-end">
                <div
                  className="w-full origin-bottom rounded-t-md bg-brand transition-all duration-slow motion-safe:animate-grow"
                  style={{ height: `${Math.max(height, 4)}%` }}
                  role="img"
                  aria-label={`${day}: ${point.value} طلب`}
                  title={`${day}: ${point.value}`}
                />
              </div>
              <span className="text-xs text-muted">{day}</span>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function followUpHref(item: CrmBlock['follow_ups_today'][number]) {
  if (item.lead_id) return `/dashboard/crm/leads?open=${item.lead_id}`;
  if (item.client_id) return '/dashboard/crm/clients';
  return '/dashboard/crm/follow-ups';
}

type Urgency = 'danger' | 'warning' | 'info';

interface InboxItem {
  key: string;
  title: string;
  meta?: string;
  urgency: Urgency;
  href: string;
  action: string;
}

const DOT: Record<Urgency, string> = {
  danger: 'bg-danger',
  warning: 'bg-warning',
  info: 'bg-primary',
};

/**
 * ما ينتظرك اليوم من كل الأقسام في قائمة واحدة، الأشد إلحاحًا أولًا.
 *
 * كانت الصفحة تبدأ بأرقام الشهر، وأغلبها أصفار، فيضيع ما يحتاج ردًّا الآن
 * بينها. كل سطر هنا له إجراء واحد يقود إلى مكان حلّه مباشرة.
 */
function buildInbox(data: Summary): InboxItem[] {
  const items: InboxItem[] = [];
  const dateFmt = new Intl.DateTimeFormat('ar', {
    day: 'numeric',
    month: 'short',
    numberingSystem: 'latn',
  });
  const timeFmt = new Intl.DateTimeFormat('ar', {
    hour: '2-digit',
    minute: '2-digit',
    numberingSystem: 'latn',
  });
  const { crm, community, my_posts: posts } = data;

  if (crm?.pending_requests) {
    items.push({
      key: 'requests',
      title:
        crm.pending_requests === 1
          ? 'طلب مشروع بانتظار المراجعة'
          : `${crm.pending_requests} طلبات مشاريع بانتظار المراجعة`,
      urgency: 'danger',
      href: '/dashboard/crm/requests',
      action: 'راجِع',
    });
  }
  if (crm?.unanswered_messages) {
    items.push({
      key: 'messages',
      title:
        crm.unanswered_messages === 1
          ? 'رسالة تواصل بلا ردّ'
          : `${crm.unanswered_messages} رسائل تواصل بلا ردّ`,
      meta: crm.unanswered_oldest_days
        ? `أقدمها قبل ${crm.unanswered_oldest_days} يومًا`
        : 'وصلت اليوم',
      urgency: crm.unanswered_oldest_days >= 2 ? 'danger' : 'warning',
      href: '/dashboard/crm/messages',
      action: 'ردّ',
    });
  }
  for (const item of crm?.follow_ups_today ?? []) {
    items.push({
      key: `follow-up-${item.id}`,
      title: item.title || 'متابعة',
      meta: [
        item.target,
        item.due_at
          ? item.overdue
            ? `متأخرة منذ ${dateFmt.format(new Date(item.due_at))}`
            : `اليوم ${timeFmt.format(new Date(item.due_at))}`
          : '',
      ]
        .filter(Boolean)
        .join(' · '),
      urgency: item.overdue ? 'danger' : 'warning',
      href: followUpHref(item),
      action: 'افتح',
    });
  }
  const moreFollowUps = (crm?.follow_ups_due_count ?? 0) - (crm?.follow_ups_today.length ?? 0);
  if (moreFollowUps > 0) {
    items.push({
      key: 'follow-ups-more',
      title: `${moreFollowUps} متابعات مستحقة أخرى`,
      urgency: 'warning',
      href: '/dashboard/crm/follow-ups',
      action: 'الكل',
    });
  }
  if (community?.reported_comments) {
    items.push({
      key: 'reports',
      title: `${community.reported_comments} تعليقات مبلّغ عنها`,
      urgency: 'danger',
      href: '/dashboard/community/reports',
      action: 'راجِع',
    });
  }
  if (community?.pending_comments) {
    items.push({
      key: 'comments',
      title: `${community.pending_comments} تعليقات بانتظار الإشراف`,
      urgency: 'warning',
      href: '/dashboard/community/comments',
      action: 'راجِع',
    });
  }
  if (posts?.in_review) {
    items.push({
      key: 'posts-review',
      title: `${posts.in_review} مقالات بانتظار الاعتماد`,
      urgency: 'info',
      href: '/dashboard/blog/posts?status=in_review',
      action: 'افتح',
    });
  }

  const order: Record<Urgency, number> = { danger: 0, warning: 1, info: 2 };
  return items.sort((a, b) => order[a.urgency] - order[b.urgency]);
}

function TodayInbox({ items }: { items: InboxItem[] }) {
  return (
    <section
      aria-labelledby="inbox-heading"
      className="mb-8 overflow-hidden rounded-xl border border-border bg-surface"
    >
      <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-3">
        <h2 id="inbox-heading" className="text-sm font-semibold">
          يحتاج إجراء
        </h2>
        {items.length ? <span className="text-xs text-muted">الأكثر إلحاحًا أولًا</span> : null}
      </div>
      {items.length === 0 ? (
        <div className="flex items-center gap-3 px-5 py-6">
          <Check className="size-5 shrink-0 text-success" aria-hidden="true" />
          <div>
            <p className="font-medium">لا شيء ينتظرك الآن</p>
            <p className="text-sm text-muted">ستظهر هنا الطلبات والرسائل والمتابعات حين تصل.</p>
          </div>
        </div>
      ) : (
        <ul className="divide-y divide-border">
          {items.map((item) => (
            <li key={item.key}>
              <Link
                href={item.href}
                className="group flex min-h-14 items-center gap-3 px-5 py-2.5 transition-colors duration-fast hover:bg-surface-hover"
              >
                <span
                  className={cn('size-2 shrink-0 rounded-full', DOT[item.urgency])}
                  aria-hidden="true"
                />
                <span className="min-w-0 flex-1">
                  <span className="truncate-line block text-sm font-medium">{item.title}</span>
                  {item.meta ? (
                    <span
                      className={cn(
                        'truncate-line block text-xs',
                        item.urgency === 'danger' ? 'text-danger' : 'text-muted',
                      )}
                    >
                      {item.meta}
                    </span>
                  ) : null}
                </span>
                <span className="shrink-0 rounded-lg border border-border px-3 py-1 text-xs font-medium group-hover:border-primary group-hover:text-primary">
                  {item.action}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

const GRID =
  'grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-border bg-border lg:grid-cols-4';

function SectionTitle({ children, action }: { children: string; action?: React.ReactNode }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-3">
      <h2 className="text-sm font-semibold text-muted">{children}</h2>
      {action}
    </div>
  );
}

function signed(value: number, suffix: string) {
  return `${value >= 0 ? '+' : ''}${value}% ${suffix}`;
}

function CrmSection({ crm }: { crm: CrmBlock }) {
  const openLeads = (crm.lead_pipeline ?? []).reduce((sum, stage) => sum + stage.count, 0);
  const weekTotal = crm.weekly_requests.reduce((sum, point) => sum + point.value, 0);
  return (
    <section aria-label="العملاء والطلبات" className="mb-8">
      <SectionTitle>العملاء والطلبات — آخر 30 يومًا</SectionTitle>
      <div className={cn(GRID, 'mb-4')}>
        <ActivityCard
          label="طلبات جديدة"
          value={crm.new_requests}
          delta={signed(crm.new_requests_delta_pct, 'عن الشهر الماضي')}
          tone={crm.new_requests_delta_pct >= 0 ? 'success' : 'danger'}
          href="/dashboard/crm/requests"
        />
        <ActivityCard
          label="عملاء نشطون"
          value={crm.active_clients}
          delta={crm.new_clients_month ? `+${crm.new_clients_month} هذا الشهر` : undefined}
          tone="success"
          href="/dashboard/crm/clients"
        />
        <ActivityCard label="عملاء محتملون مفتوحون" value={openLeads} href="/dashboard/crm/leads" />
        <ActivityCard
          label="رسائل بلا ردّ"
          value={crm.unanswered_messages}
          tone={crm.unanswered_messages ? 'warning' : 'default'}
          href="/dashboard/crm/messages"
        />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        {weekTotal ? (
          <WeeklyChart series={crm.weekly_requests} />
        ) : (
          <section className="rounded-xl border border-border bg-surface p-5">
            <h2 className="text-sm font-semibold">الطلبات الواردة — آخر 7 أيام</h2>
            <p className="mt-2 text-sm text-muted">لم يصل طلب هذا الأسبوع.</p>
          </section>
        )}
        {crm.lead_pipeline ? <LeadPipeline stages={crm.lead_pipeline} /> : null}
      </div>
    </section>
  );
}

const STAGE_SHADES = [
  'bg-primary',
  'bg-primary/75',
  'bg-primary/55',
  'bg-primary/40',
  'bg-primary/25',
];

/**
 * أين يتكدّس العمل في المسار: شريط واحد مقسوم بحجم كل مرحلة. المراحل
 * الفارغة تُذكر في سطر واحد بدل سبع خانات أغلبها صفر.
 */
function LeadPipeline({ stages }: { stages: NonNullable<CrmBlock['lead_pipeline']> }) {
  const total = stages.reduce((sum, stage) => sum + stage.count, 0);
  const filled = stages.filter((stage) => stage.count > 0);
  return (
    <section className="rounded-xl border border-border bg-surface p-5">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="text-sm font-semibold">
          مسار العملاء المحتملين — <span className="num">{total}</span> مفتوح
        </h2>
        <Link href="/dashboard/crm/leads" className="text-xs text-primary hover:underline">
          اللوحة
        </Link>
      </div>
      {total ? (
        <>
          <div className="flex h-2.5 gap-0.5 overflow-hidden rounded-full" aria-hidden="true">
            {filled.map((stage, index) => (
              <div
                key={stage.status}
                className={STAGE_SHADES[Math.min(index, STAGE_SHADES.length - 1)]}
                style={{ flexGrow: stage.count }}
              />
            ))}
          </div>
          <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm">
            {filled.map((stage, index) => (
              <li key={stage.status} className="flex items-center gap-1.5">
                <span
                  className={cn(
                    'size-2 rounded-full',
                    STAGE_SHADES[Math.min(index, STAGE_SHADES.length - 1)],
                  )}
                  aria-hidden="true"
                />
                <span className="text-muted">{stage.label}</span>
                <span className="num font-medium">{stage.count}</span>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="text-sm text-muted">لا عملاء محتملين مفتوحين الآن.</p>
      )}
    </section>
  );
}

function MyPostsSection({ posts }: { posts: MyPostsBlock }) {
  const dateFmt = new Intl.DateTimeFormat('ar', {
    day: 'numeric',
    month: 'short',
    numberingSystem: 'latn',
  });
  return (
    <section aria-label="مقالاتي" className="mb-8">
      <SectionTitle
        action={
          <Link href="/dashboard/blog/posts" className="text-xs text-primary hover:underline">
            كل المقالات
          </Link>
        }
      >
        مقالاتي
      </SectionTitle>
      <div className={cn(GRID, 'mb-4')}>
        <ActivityCard
          label="مسودات"
          value={posts.drafts}
          icon={PenLine}
          href="/dashboard/blog/posts?status=draft"
        />
        <ActivityCard
          label="قيد المراجعة"
          value={posts.in_review}
          tone="warning"
          delta={posts.in_review ? 'بانتظار الاعتماد' : undefined}
          icon={Clock3}
          href="/dashboard/blog/posts?status=in_review"
        />
        <ActivityCard
          label="مجدولة"
          value={posts.scheduled}
          icon={CalendarClock}
          href="/dashboard/blog/posts?status=scheduled"
        />
        <ActivityCard
          label="منشورة"
          value={posts.published}
          // مقالاتك أنت؛ مقالات الموقع كله بجانبها كي لا يوحي الصفر بأن الموقع بلا مقالات
          delta={
            posts.site_published !== undefined && posts.site_published !== posts.published
              ? `${posts.site_published} منشورة في الموقع`
              : undefined
          }
          icon={Check}
          href="/dashboard/blog/posts?status=published"
        />
      </div>
      <div className="rounded-xl border border-border bg-surface p-5">
        <h3 className="mb-3 text-sm font-semibold">آخر ما عملت عليه</h3>
        {posts.recent.length ? (
          <ul className="flex flex-col divide-y divide-border">
            {posts.recent.map((post) => (
              <li key={post.id} className="flex items-center justify-between gap-3 py-3">
                {/* يفتح نموذج المقال مباشرة في القائمة */}
                <Link
                  href={`/dashboard/blog/posts?edit=${encodeURIComponent(post.slug)}`}
                  className="truncate-line min-w-0 text-sm font-medium hover:text-primary hover:underline"
                >
                  {post.title}
                </Link>
                <span className="flex shrink-0 items-center gap-3">
                  <Badge
                    tone={
                      post.status === 'published'
                        ? 'success'
                        : post.status === 'in_review'
                          ? 'warning'
                          : 'default'
                    }
                  >
                    {post.status_display}
                  </Badge>
                  <span className="num text-xs text-muted">
                    {dateFmt.format(new Date(post.updated_at))}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="py-6 text-center text-sm text-muted">
            لم تكتب مقالًا بعد.{' '}
            <Link href="/dashboard/blog/posts" className="text-primary underline underline-offset-4">
              ابدأ أول مقال
            </Link>
          </p>
        )}
      </div>
    </section>
  );
}

function MarketingSection({
  marketing,
  analytics,
}: {
  marketing?: MarketingBlock;
  analytics?: Summary['analytics'];
}) {
  const last = marketing?.last_campaign;
  const rate = (part: number) =>
    last && last.sent_count ? `${Math.round((part * 100) / last.sent_count)}%` : '—';
  return (
    <section aria-label="التسويق والزيارات" className="mb-8">
      <SectionTitle>التسويق والزيارات — آخر 30 يومًا</SectionTitle>
      <div className={cn(GRID, 'mb-4')}>
        {marketing ? (
          <>
            <ActivityCard
              label="مشتركون نشطون"
              value={marketing.active}
              delta={`+${marketing.new_month} هذا الشهر`}
              tone="success"
              icon={Mail}
              href="/dashboard/marketing/subscribers"
            />
            <ActivityCard
              label="ألغوا الاشتراك"
              value={marketing.unsubscribed_month}
              delta={marketing.pending ? `${marketing.pending} بانتظار التأكيد` : undefined}
              icon={UserMinus}
              href="/dashboard/marketing/subscribers"
            />
            <ActivityCard
              // المجدولة وحدها «في الطريق للإرسال»؛ المسودة لم تُراجع ولم يُحدد
              // جمهورها — جمعهما معًا سمّى مسودتين بلا مستلمين «جاهزتين» (ST-03)
              label="حملات مجدولة للإرسال"
              value={marketing.scheduled}
              delta={marketing.drafts ? `${marketing.drafts} مسودة` : undefined}
              icon={Send}
              href="/dashboard/marketing/campaigns"
            />
          </>
        ) : null}
        {analytics ? (
          <ActivityCard
            label="مشاهدات الصفحات"
            value={analytics.views_month}
            delta={`${analytics.visitors_month} زائر · ${signed(analytics.views_delta_pct, 'عن الشهر الماضي')}`}
            tone={analytics.views_delta_pct >= 0 ? 'success' : 'danger'}
            icon={BarChart3}
            href="/dashboard/analytics"
          />
        ) : null}
      </div>
      {marketing ? (
        <div className="rounded-xl border border-border bg-surface p-5">
          <h3 className="mb-3 text-sm font-semibold">آخر حملة مُرسلة</h3>
          {last ? (
            <div className="flex flex-wrap items-center justify-between gap-4">
              <Link
                href={`/dashboard/marketing/campaigns/${last.id}`}
                className="min-w-0 font-medium hover:text-primary hover:underline"
              >
                {last.subject_ar || 'بلا عنوان'}
              </Link>
              <dl className="flex gap-6 text-sm">
                <div>
                  <dt className="text-xs text-muted">أُرسلت إلى</dt>
                  <dd className="num font-medium">{last.sent_count}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted">فتح</dt>
                  <dd className="num font-medium">{rate(last.open_count)}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted">نقر</dt>
                  <dd className="num font-medium">{rate(last.click_count)}</dd>
                </div>
              </dl>
            </div>
          ) : (
            <p className="py-4 text-center text-sm text-muted">
              لم تُرسل أي حملة بعد.{' '}
              <Link
                href="/dashboard/marketing/campaigns/new"
                className="text-primary hover:underline"
              >
                أنشئ أول حملة
              </Link>
            </p>
          )}
        </div>
      ) : null}
    </section>
  );
}

function SiteSection({ site }: { site: NonNullable<Summary['site']> }) {
  return (
    <section aria-labelledby="checklist-heading" className="mb-8">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 id="checklist-heading" className="text-sm font-semibold text-muted">
          اكتمال الموقع
        </h2>
        <span className="num text-sm font-medium">{site.completion}%</span>
      </div>

      <div
        className="mb-4 h-2 overflow-hidden rounded-full bg-surface-hover"
        role="progressbar"
        aria-valuenow={site.completion}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label="نسبة اكتمال الموقع"
      >
        <div
          className="h-full rounded-full bg-brand transition-all"
          style={{ width: `${site.completion}%` }}
        />
      </div>

      <ul className="grid gap-px overflow-hidden rounded-xl border border-border bg-border sm:grid-cols-2 sm:[&>li:last-child:nth-child(odd)]:col-span-2">
        {site.checklist.map((entry) => (
          <li key={entry.key} className="flex items-start gap-3 bg-surface p-3">
            {entry.done ? (
              <Check className="mt-0.5 size-4 shrink-0 text-success" aria-hidden="true" />
            ) : (
              <CircleDashed className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden="true" />
            )}
            <div className="min-w-0">
              {entry.href && !entry.done ? (
                <Link href={entry.href} className="text-sm hover:text-primary hover:underline">
                  {entry.label}
                </Link>
              ) : (
                <p className={cn('text-sm', entry.done && 'text-muted line-through')}>
                  {entry.label}
                </p>
              )}
              {!entry.done && entry.hint ? (
                <p className="mt-0.5 text-xs text-muted">{entry.hint}</p>
              ) : null}
            </div>
          </li>
        ))}
      </ul>

      <p className="mt-3 text-xs text-muted">
        منشور: <span className="num">{site.services_published}</span> خدمة وحل،{' '}
        <span className="num">{site.projects_published}</span> مشروع،{' '}
        <span className="num">{site.case_studies_published}</span> دراسة حالة ·{' '}
        <span className="num">{site.media_files}</span> ملف في مكتبة الوسائط.
      </p>
    </section>
  );
}

function SystemSection({ system }: { system: NonNullable<Summary['system']> }) {
  const items = [
    { label: 'أعضاء', value: system.members, href: '/dashboard/users' },
    { label: 'فريق اللوحة', value: system.staff, href: '/dashboard/users' },
    { label: 'بريد غير مؤكد', value: system.unverified, href: '/dashboard/users' },
    {
      label: 'إشعارات غير مقروءة',
      value: system.unread_notifications,
      href: '/dashboard/notifications',
    },
    {
      label: 'أحداث التدقيق اليوم',
      value: system.audit_events_today,
      href: '/dashboard/audit-logs',
    },
  ];
  return (
    <section aria-label="النظام" className="mb-8">
      <SectionTitle>النظام</SectionTitle>
      <ul className="grid gap-px overflow-hidden rounded-xl border border-border bg-border sm:grid-cols-3 lg:grid-cols-5">
        {items.map((item) => (
          <li key={item.label} className="bg-surface">
            <Link href={item.href} className="flex flex-col gap-1 p-4 hover:bg-surface-hover">
              <span className="text-xs text-muted">{item.label}</span>
              <span className="num text-h3 font-semibold">{item.value}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** سطر يصف ما تعرضه الصفحة لهذا الدور — الصفحة نفسها تختلف من دور لآخر. */
const ROLE_INTRO: Record<string, string> = {
  super_admin: 'كل أقسام المنصّة في مكان واحد.',
  content_manager: 'محتوى الموقع ومقالاتك والتعليقات بانتظار الإشراف.',
  editor: 'مقالاتك وحالتها.',
  crm_manager: 'الطلبات والعملاء والرسائل ومتابعات اليوم.',
  marketing_manager: 'المشتركون والحملات وزيارات الموقع.',
};

export default function DashboardHomePage() {
  const { data, isLoading, isError, error, refetch } = useSummary();
  const { user } = useAuth();

  if (isLoading) {
    return <ListSkeleton />;
  }

  if (isError || !data) {
    return (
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
    );
  }

  const intro = ROLE_INTRO[data.role] ?? ROLE_INTRO.super_admin;
  const inbox = buildInbox(data);
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'صباح الخير' : 'مساء الخير';

  return (
    <div className="mx-auto max-w-6xl">
      <header className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-h2 font-semibold">
            {user?.full_name ? `${greeting}، ${user.full_name}` : greeting}
          </h1>
          <p className="mt-1 text-sm text-muted">
            {inbox.length
              ? inbox.length === 1
                ? 'أمر واحد يحتاجك اليوم.'
                : `${inbox.length} أمور تحتاجك اليوم.`
              : intro}
          </p>
        </div>
        {data.role_display ? <Badge>{data.role_display}</Badge> : null}
      </header>

      <TodayInbox items={inbox} />

      {data.crm ? <CrmSection crm={data.crm} /> : null}

      {data.my_posts ? <MyPostsSection posts={data.my_posts} /> : null}

      {data.marketing || data.analytics ? (
        <MarketingSection marketing={data.marketing} analytics={data.analytics} />
      ) : null}

      {data.site ? <SiteSection site={data.site} /> : null}

      {data.system ? <SystemSection system={data.system} /> : null}

      {data.sections.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-surface p-10 text-center">
          <p className="font-medium">لا توجد أقسام مرتبطة بدورك بعد.</p>
          <p className="mt-2 text-sm text-muted">
            تواصل مع المدير العام لمنحك الصلاحيات التي يحتاجها عملك.
          </p>
        </div>
      ) : null}
    </div>
  );
}
