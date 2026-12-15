'use client';

import {
  Ban,
  Bell,
  Boxes,
  CalendarClock,
  ChevronDown,
  ChartNoAxesColumn,
  CircleHelp,
  Cpu,
  Download,
  FileText,
  Flag,
  FolderKanban,
  GraduationCap,
  DatabaseBackup,
  History,
  Home,
  Image as ImageIcon,
  Inbox,
  LayoutDashboard,
  LayoutTemplate,
  ListChecks,
  Mail,
  MailOpen,
  Megaphone,
  MessageSquare,
  PenLine,
  Quote,
  Settings,
  Sparkles,
  Tags,
  UserPlus,
  Users,
  Wrench,
  type LucideIcon,
} from 'lucide-react';
import NextImage from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';

import { BRAND_MARK_SRC } from '@/components/layout/site-mark';
import { useAuth } from '@/contexts/AuthContext';
import { api } from '@/lib/api/client';
import { DASHBOARD_NAV } from '@/lib/constants/dashboard-nav';
import { cn } from '@/lib/utils/cn';

/** الأقسام حاضرة بحسب صلاحيات المستخدم — الغائب منها لا شارة له. */
interface NavSummary {
  crm?: {
    pending_requests: number;
    unanswered_messages: number;
    follow_ups_today: unknown[];
    follow_ups_due_count?: number;
  };
  community?: { pending_comments: number; reported_comments: number };
}

interface MediaRefLite {
  url: string;
  alt: string;
  width: number | null;
  height: number | null;
}

interface SiteIdentity {
  site_name: string;
  logo_light: MediaRefLite | null;
  logo_dark: MediaRefLite | null;
}

/**
 * هوية الموقع كما يضبطها المستخدم في الإعدادات.
 *
 * اللوحة عربية دائمًا فاللغة صريحة. النقطة عامة، ونتيجتها تُخزَّن طويلًا
 * لأن الاسم والشعار نادرا التغيّر.
 */
function useSiteIdentity() {
  return useQuery({
    queryKey: ['site-identity'],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data } = await api.get<SiteIdentity>('/settings/', {
        params: { lang: 'ar' },
      });
      return data;
    },
  });
}

/** أعداد «بحاجة انتباه» بجانب عناصر القائمة — من ملخّص اللوحة المخزَّن مؤقتًا. */
function useNavBadges(): Record<string, number> {
  const { data } = useQuery({
    queryKey: ['dashboard-summary'],
    queryFn: async () => {
      const { data } = await api.get<NavSummary>('/dashboard/summary/');
      return data;
    },
    staleTime: 60_000,
  });
  // نفس مفتاح عدّاد الشريط العلوي: طلب واحد يغذّي الاثنين
  const { data: unread = 0 } = useQuery({
    queryKey: ['notifications', 'unread-count'],
    queryFn: async () => {
      const { data } = await api.get<{ unread: number }>('/notifications/unread-count/');
      return data.unread;
    },
    refetchInterval: 60_000,
  });
  const { crm, community } = data ?? {};
  return {
    '/dashboard/notifications': unread,
    ...(crm
      ? {
          '/dashboard/crm/requests': crm.pending_requests,
          '/dashboard/crm/messages': crm.unanswered_messages,
          // المستحق اليوم والمتأخر بعدده الكامل — القائمة نفسها مقصوصة على 6
          '/dashboard/crm/follow-ups':
            crm.follow_ups_due_count ?? crm.follow_ups_today?.length ?? 0,
        }
      : {}),
    ...(community
      ? {
          '/dashboard/community/comments': community.pending_comments,
          '/dashboard/community/reports': community.reported_comments,
        }
      : {}),
  };
}

const ICONS: Record<string, LucideIcon> = {
  DatabaseBackup,
  LayoutDashboard,
  Home,
  Wrench,
  Boxes,
  FolderKanban,
  FileText,
  Cpu,
  Quote,
  ListChecks,
  CircleHelp,
  ChartNoAxesColumn,
  Download,
  GraduationCap,
  Image: ImageIcon,
  Bell,
  Settings,
  Users,
  UserPlus,
  Inbox,
  Mail,
  MailOpen,
  Megaphone,
  LayoutTemplate,
  Sparkles,
  CalendarClock,
  PenLine,
  Tags,
  MessageSquare,
  Flag,
  Ban,
  History,
};

/** ارتفاع العلامة المعروض — يقابل `h-8`. */
const MARK_HEIGHT = 32;

/**
 * أبعاد العرض لا أبعاد الملف: تمرير أبعاد الأصل يجعل Next يبني مجموعة
 * مصادر بمقاسات الشاشات كاملة لصورة تُعرض بارتفاع 32 بكسل.
 */
function markSize(media: { width: number | null; height: number | null }) {
  const ratio = media.width && media.height ? media.width / media.height : 1;
  return { width: Math.max(1, Math.round(MARK_HEIGHT * ratio)), height: MARK_HEIGHT };
}

/**
 * علامة الموقع في اللوحة — تتبع الإعدادات لا اسمًا مكتوبًا في الشيفرة.
 *
 * النسختان الفاتحة والداكنة تتبادلان الظهور بالـ CSS كما في ترويسة الموقع.
 * أثناء التحميل يظهر هيكل صامت: عرض اسم افتراضي ثم استبداله يُربك القارئ.
 */
function SidebarBrand() {
  const { data, isPending } = useSiteIdentity();

  if (isPending) {
    return (
      <span className="flex items-center gap-2" aria-hidden="true">
        <span className="size-8 shrink-0 animate-pulse rounded-lg bg-surface-hover" />
        <span className="h-4 w-24 animate-pulse rounded bg-surface-hover" />
      </span>
    );
  }

  const name = data?.site_name || 'لوحة التحكم';
  const light = data?.logo_light ?? data?.logo_dark;
  const dark = data?.logo_dark ?? data?.logo_light;

  if (!light || !dark) {
    return (
      <>
        <NextImage src={BRAND_MARK_SRC} alt="" width={32} height={32} className="size-8 shrink-0" />
        <span className="truncate">{name}</span>
      </>
    );
  }

  // شعار واحد مرفوع: نسختان متطابقتان تعنيان تحميلًا مضاعفًا بلا فائدة
  if (light.url === dark.url) {
    return (
      <>
        <NextImage
          src={light.url}
          alt={light.alt || name}
          {...markSize(light)}
          className="h-8 w-auto object-contain"
        />
        <span className="sr-only">{name}</span>
      </>
    );
  }

  return (
    <>
      <NextImage
        src={light.url}
        alt={light.alt || name}
        {...markSize(light)}
        className="h-8 w-auto object-contain dark:hidden"
      />
      <NextImage
        src={dark.url}
        alt={dark.alt || name}
        {...markSize(dark)}
        className="hidden h-8 w-auto object-contain dark:block"
      />
      <span className="sr-only">{name}</span>
    </>
  );
}

// v2: بعض المجموعات تبدأ مطويّة، فالمحفوظ صار «ما غيّره المستخدم» لا «ما طواه».
// مفتاح جديد كي لا تُقرأ قائمة المطويّات القديمة بالمعنى الجديد
const TOGGLED_KEY = 'dashboard-nav-toggled-v2';

/**
 * المجموعات المطويّة: لكل مجموعة حالة افتراضية (مفتوحة، أو مطويّة إن كانت
 * قليلة الاستعمال)، ويعكسها المستخدم فيُحفظ اختياره في المتصفح. المجموعة
 * التي فيها الصفحة الحالية تبقى مفتوحة دائمًا، فلا يضيع موضعه.
 */
function useGroupToggles() {
  const [toggled, setToggled] = useState<string[]>([]);
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(TOGGLED_KEY) ?? '[]');
      if (Array.isArray(saved)) setToggled(saved);
    } catch {}
  }, []);
  function toggle(label: string) {
    setToggled((current) => {
      const next = current.includes(label)
        ? current.filter((item) => item !== label)
        : [...current, label];
      try {
        localStorage.setItem(TOGGLED_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
  }
  function isOpenByUser(label: string, collapsedByDefault = false) {
    return collapsedByDefault ? toggled.includes(label) : !toggled.includes(label);
  }
  return { isOpenByUser, toggle };
}

/** ما ينتظر ردًّا منك يُلوَّن تنبيهًا؛ الإشعارات عدّ عادي. */
const URGENT_BADGES = new Set([
  '/dashboard/crm/requests',
  '/dashboard/crm/messages',
  '/dashboard/crm/follow-ups',
  '/dashboard/community/reports',
]);

export function DashboardSidebar({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const { can, user } = useAuth();
  const isSuperAdmin = Boolean(
    user && (user.role === 'super_admin' || user.permissions.includes('*')),
  );
  const badges = useNavBadges();
  const { isOpenByUser, toggle } = useGroupToggles();
  const isActive = (href: string) =>
    href === '/dashboard' ? pathname === '/dashboard' : pathname.startsWith(href);

  return (
    <nav aria-label="قائمة لوحة التحكم" className="flex h-full flex-col gap-5 p-3">
      <Link
        href="/dashboard"
        onClick={onNavigate}
        className="flex items-center gap-2 px-2 text-lg font-bold"
      >
        <SidebarBrand />
      </Link>

      <div className="flex flex-1 flex-col gap-3 overflow-y-auto">
        {DASHBOARD_NAV.map((group) => {
          // الصلاحيات تُخفي العناصر غير المتاحة — لا فائدة من رابط يعطي 403
          const items = group.items.filter(
            (item) =>
              (!item.superAdmin || isSuperAdmin) && (!item.permission || can(item.permission)),
          );
          if (!items.length) return null;
          const hasActive = items.some((item) => isActive(item.href));
          const open =
            !group.label || hasActive || isOpenByUser(group.label, group.collapsedByDefault);
          const groupBadge = items.reduce((sum, item) => sum + (badges[item.href] ?? 0), 0);
          const listId = `nav-group-${group.label}`;

          return (
            <div key={group.label || 'root'}>
              {group.label ? (
                <button
                  type="button"
                  onClick={() => toggle(group.label)}
                  disabled={hasActive}
                  aria-expanded={open}
                  aria-controls={listId}
                  className="mb-0.5 flex min-h-11 w-full items-center gap-2 rounded px-2.5 text-xs lg:min-h-8 font-medium text-muted hover:text-foreground disabled:cursor-default disabled:hover:text-muted"
                >
                  <span className="flex-1 text-start">{group.label}</span>
                  {!open && groupBadge > 0 ? (
                    <span className="num rounded-full bg-primary-soft px-1.5 text-primary">
                      {groupBadge > 99 ? '99+' : groupBadge}
                    </span>
                  ) : null}
                  {hasActive ? null : (
                    <ChevronDown
                      className={cn(
                        'size-3.5 transition-transform motion-reduce:transition-none',
                        !open && 'rotate-90 rtl:-rotate-90',
                      )}
                      aria-hidden="true"
                    />
                  )}
                </button>
              ) : null}
              <ul
                id={listId}
                hidden={!open}
                // الصنف flex يغلب سمة hidden في CSS، فالطيّ يحتاج صنفه الصريح
                className={cn('flex flex-col gap-0.5', !open && 'hidden')}
              >
                {items.map((item) => {
                  const Icon = ICONS[item.icon] ?? LayoutDashboard;
                  const active = isActive(item.href);
                  const badge = badges[item.href] ?? 0;
                  const urgent = URGENT_BADGES.has(item.href);

                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        onClick={onNavigate}
                        aria-current={active ? 'page' : undefined}
                        className={cn(
                          'relative flex min-h-11 items-center gap-3 rounded-lg px-2.5 text-sm transition-colors lg:min-h-9',
                          // شريط تمييز جانبي عند النشاط — يتبع اتجاه اللغة
                          "before:absolute before:inset-y-2 before:start-0 before:w-0.5 before:rounded-full before:content-['']",
                          active
                            ? 'bg-primary-soft font-medium text-primary before:bg-brand'
                            : 'text-muted before:bg-transparent hover:bg-surface-hover hover:text-foreground',
                        )}
                      >
                        <Icon className="size-4 shrink-0" aria-hidden="true" />
                        <span className="flex-1 truncate">{item.label}</span>
                        {badge > 0 ? (
                          <span
                            className={cn(
                              'grid min-w-5 shrink-0 place-items-center rounded-full px-1.5 text-xs font-bold',
                              urgent
                                ? 'bg-danger-soft text-danger'
                                : active
                                  ? 'bg-primary text-primary-foreground'
                                  : 'bg-primary-soft text-primary',
                            )}
                            aria-label={urgent ? `${badge} بانتظار ردّك` : `${badge} بحاجة انتباه`}
                          >
                            <span className="num">{badge > 99 ? '99+' : badge}</span>
                          </span>
                        ) : null}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </div>
    </nav>
  );
}
