'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Bell, ExternalLink, LoaderCircle, LogOut, Menu, Search } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useMemo, useRef, useState } from 'react';

import { ScrollHeader } from '@/components/layout/scroll-header';
import { ThemeToggle } from '@/components/layout/theme-toggle';
import { useAuth } from '@/contexts/AuthContext';
import { api } from '@/lib/api/client';
import { DASHBOARD_NAV } from '@/lib/constants/dashboard-nav';
import { cn } from '@/lib/utils/cn';

interface SearchGroup {
  key: string;
  label: string;
  results: { title: string; subtitle: string; href: string }[];
}

interface SearchOption {
  id: string;
  title: string;
  subtitle?: string;
  href: string;
}

/**
 * بحث اللوحة: أقسام اللوحة فورًا من العميل، ثم سجلات حقيقية من الخادم
 * (طلبات، عملاء، رسائل، محتوى) مجمّعة — كل مجموعة يحجبها الخادم حسب الصلاحية.
 * يفتح بـ ⌘K / Ctrl+K، والأسهم تتنقّل بين كل النتائج كقائمة واحدة (active-descendant).
 */
function DashboardSearch() {
  const { user, can } = useAuth();
  const router = useRouter();
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [term, setTerm] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [shortcut, setShortcut] = useState('⌘K');

  // تأخير 250ms: طلب واحد بعد توقف الكتابة لا طلب لكل حرف
  useEffect(() => {
    const timer = setTimeout(() => setTerm(query.trim()), 250);
    return () => clearTimeout(timer);
  }, [query]);

  // نفس شرط القائمة الجانبية: «النسخ الاحتياطي» للمدير العام وحده — كان
  // يظهر هنا للجميع ثم ترفضه صفحته
  const isSuperAdmin = Boolean(
    user && (user.role === 'super_admin' || user.permissions.includes('*')),
  );
  const items = useMemo(
    () =>
      DASHBOARD_NAV.flatMap((group) => group.items).filter(
        (item) => (!item.superAdmin || isSuperAdmin) && (!item.permission || can(item.permission)),
      ),
    [can, isSuperAdmin],
  );

  const sections = useMemo(() => {
    const needle = query.trim();
    if (!needle) return [];
    return items.filter((item) => item.label.includes(needle)).slice(0, 5);
  }, [query, items]);

  const server = useQuery({
    queryKey: ['dashboard-search', term],
    queryFn: async ({ signal }) => {
      const { data } = await api.get<{ groups: SearchGroup[] }>('/dashboard/search/', {
        params: { q: term },
        signal,
      });
      return data.groups;
    },
    enabled: term.length >= 2,
    staleTime: 30_000,
    placeholderData: keepPreviousData,
  });

  // المجموعات كما تُعرض، والخيارات مسطّحة بنفس الترتيب لتتنقّل الأسهم عبرها
  const groups = useMemo(() => {
    const list: { key: string; label: string; options: SearchOption[] }[] = [];
    if (sections.length) {
      list.push({
        key: 'sections',
        label: 'أقسام اللوحة',
        options: sections.map((item) => ({
          id: `s:${item.href}`,
          title: item.label,
          href: item.href,
        })),
      });
    }
    if (term.length >= 2 && query.trim().length >= 2) {
      for (const group of server.data ?? []) {
        list.push({
          key: group.key,
          label: group.label,
          options: group.results.map((result, index) => ({
            id: `${group.key}:${index}:${result.href}`,
            title: result.title,
            subtitle: result.subtitle,
            href: result.href,
          })),
        });
      }
    }
    return list;
  }, [sections, server.data, term, query]);
  const options = useMemo(() => groups.flatMap((group) => group.options), [groups]);

  useEffect(() => {
    if (!/Mac|iPhone|iPad/.test(navigator.platform)) setShortcut('Ctrl K');
    function onKey(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // النتائج تتغير بعد وصول رد الخادم — المؤشر لا يبقى خارج القائمة
  useEffect(() => {
    if (active >= options.length) setActive(0);
  }, [options.length, active]);

  function go(href: string) {
    setQuery('');
    setTerm('');
    setOpen(false);
    inputRef.current?.blur();
    router.push(href);
  }

  const searching = server.isFetching && query.trim().length >= 2;
  const noMatches =
    query.trim().length >= 2 && term === query.trim() && !server.isFetching && !options.length;
  const expanded = open && (options.length > 0 || noMatches);
  const optionId = (index: number) => `${listId}-option-${index}`;

  return (
    <div className="relative hidden flex-1 sm:block sm:max-w-md">
      <Search
        className="pointer-events-none absolute inset-y-0 start-3 my-auto size-4 text-muted"
        aria-hidden="true"
      />
      <input
        ref={inputRef}
        type="search"
        role="combobox"
        aria-expanded={expanded}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={expanded && options.length ? optionId(active) : undefined}
        aria-busy={searching}
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          setActive(0);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' && options.length) {
            event.preventDefault();
            setOpen(true);
            setActive((current) => (current + 1) % options.length);
          }
          if (event.key === 'ArrowUp' && options.length) {
            event.preventDefault();
            setActive((current) => (current - 1 + options.length) % options.length);
          }
          if (event.key === 'Enter' && options[active]) go(options[active].href);
          if (event.key === 'Escape') setOpen(false);
        }}
        placeholder="ابحث عن قسم أو طلب أو عميل…"
        aria-label="بحث في اللوحة: الأقسام والسجلات"
        className="min-h-11 w-full rounded-lg border border-border bg-surface ps-9 pe-24 text-sm focus-visible:ring-2 focus-visible:ring-ring"
      />
      {/* الحاوية تتموضع باتجاه اللوحة (RTL): `dir="ltr"` على العنصر المتموضع
          نفسه كان يقلب «النهاية» فيقع الاختصار فوق أيقونة البحث. الاتجاه
          اللاتيني للنص وحده، والمؤشر الدوّار بجواره في صف واحد فلا يتراكبان */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 end-3 flex items-center gap-2"
      >
        {searching ? <LoaderCircle className="size-4 animate-spin text-muted" /> : null}
        <kbd
          dir="ltr"
          className="h-6 whitespace-nowrap rounded border border-border px-1.5 text-xs leading-6 text-muted"
        >
          {shortcut}
        </kbd>
      </span>
      {expanded ? (
        <div
          id={listId}
          role="listbox"
          aria-label="نتائج البحث"
          className="absolute inset-x-0 top-full z-30 mt-1 max-h-[70vh] overflow-y-auto rounded-lg border border-border bg-surface edge-light"
        >
          {noMatches ? (
            <p className="px-3 py-4 text-center text-sm text-muted">لا نتائج لهذا البحث.</p>
          ) : null}
          {groups.map((group) => (
            <div
              key={group.key}
              role="group"
              aria-labelledby={`${listId}-${group.key}`}
              className="border-b border-border py-1 last:border-b-0"
            >
              <div
                id={`${listId}-${group.key}`}
                role="presentation"
                className="px-3 pb-1 pt-2 text-xs font-medium text-muted"
              >
                {group.label}
              </div>
              {group.options.map((option) => {
                const index = options.indexOf(option);
                return (
                  <div
                    key={option.id}
                    id={optionId(index)}
                    role="option"
                    aria-selected={index === active}
                    // mousedown يسبق blur فلا يُغلق قبل التنقّل
                    onMouseDown={(event) => {
                      event.preventDefault();
                      go(option.href);
                    }}
                    onMouseEnter={() => setActive(index)}
                    className={`flex min-h-11 cursor-pointer flex-col justify-center px-3 py-1.5 text-start text-sm text-foreground ${
                      index === active ? 'bg-surface-hover' : ''
                    }`}
                  >
                    <span className="truncate">{option.title}</span>
                    {option.subtitle ? (
                      <span className="truncate text-xs text-muted">{option.subtitle}</span>
                    ) : null}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function useUnreadCount() {
  return useQuery({
    queryKey: ['notifications', 'unread-count'],
    queryFn: async () => {
      const { data } = await api.get<{ unread: number }>('/notifications/unread-count/');
      return data.unread;
    },
    // استقصاء كل دقيقة — WebSocket ليس مبرَّرًا لهذا الحجم
    refetchInterval: 60_000,
  });
}

export function DashboardTopbar({ onOpenMenu }: { onOpenMenu: () => void }) {
  const { user, logout } = useAuth();
  const router = useRouter();
  const { data: unread = 0 } = useUnreadCount();

  async function onLogout() {
    await logout();
    router.replace('/dashboard/login');
  }

  return (
    // glass-bar بعتامة solid في الحالتين: الجداول تمرّ تحته مباشرة بنص 13px، فلا
    // تخفيف فوق «البطل» هنا. بعد التمرير ظل يفصله عن رؤوس الجداول
    <ScrollHeader
      className={cn(
        'glass-bar sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b border-border px-4 [--glass-rest:var(--glass-solid)]',
        'transition-shadow duration-300 ease-out',
        'data-[scrolled=true]:shadow-[0_6px_20px_-12px_rgb(15_23_42/0.25)]',
        'dark:data-[scrolled=true]:shadow-[inset_0_-1px_0_rgb(255_255_255/0.04),0_6px_20px_-12px_rgb(0_0_0/0.5)]',
      )}
    >
      <button
        type="button"
        onClick={onOpenMenu}
        aria-label="فتح القائمة"
        className="inline-flex size-11 items-center justify-center rounded text-foreground hover:bg-surface-hover lg:hidden"
      >
        <Menu className="size-5" aria-hidden="true" />
      </button>

      <DashboardSearch />

      <div className="flex items-center justify-end gap-2 ms-auto">
        <Link
          href="/ar"
          target="_blank"
          rel="noopener noreferrer"
          className="hidden min-h-11 items-center gap-2 rounded px-3 text-sm text-muted hover:bg-surface-hover hover:text-foreground sm:inline-flex"
        >
          <ExternalLink className="size-4 flip-rtl" aria-hidden="true" />
          عرض الموقع
        </Link>

        <Link
          href="/dashboard/notifications"
          className="relative inline-flex size-11 items-center justify-center rounded text-muted hover:bg-surface-hover hover:text-foreground"
          aria-label={unread > 0 ? `الإشعارات، ${unread} غير مقروء` : 'الإشعارات'}
        >
          <Bell className="size-5" aria-hidden="true" />
          {unread > 0 ? (
            // B3: لا نص دون 12px — عدّاد الشارة بحجم الحد الأدنى ورقم جدولي
            <span className="absolute end-1 top-1 grid min-w-5 place-items-center rounded-full bg-danger px-1 text-xs font-semibold leading-5 text-danger-foreground">
              <span className="num">{unread > 99 ? '99+' : unread}</span>
            </span>
          ) : null}
        </Link>

        <ThemeToggle />

        <div className="flex items-center gap-2 border-s border-border ps-2">
          <div className="hidden text-end sm:block">
            <p className="text-sm font-medium leading-tight">{user?.full_name}</p>
            <p className="text-xs text-muted">{user?.role_display}</p>
          </div>
          <button
            type="button"
            onClick={onLogout}
            aria-label="تسجيل الخروج"
            title="تسجيل الخروج"
            className="inline-flex size-11 items-center justify-center rounded text-muted hover:bg-surface-hover hover:text-danger"
          >
            <LogOut className="size-5 flip-rtl" aria-hidden="true" />
          </button>
        </div>
      </div>
    </ScrollHeader>
  );
}
