'use client';

import { useQuery } from '@tanstack/react-query';
import { Bell, ExternalLink, LogOut, Menu, Search } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useMemo, useRef, useState } from 'react';

import { ThemeToggle } from '@/components/layout/theme-toggle';
import { useAuth } from '@/contexts/AuthContext';
import { api } from '@/lib/api/client';
import { DASHBOARD_NAV } from '@/lib/constants/dashboard-nav';

/**
 * انتقال سريع إلى أقسام اللوحة — عميل بالكامل، بلا نقطة نهاية بحث.
 * يفتح بـ ⌘K / Ctrl+K، والأسهم تتنقّل بين النتائج (active-descendant).
 */
function DashboardSearch() {
  const { user, can } = useAuth();
  const router = useRouter();
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [shortcut, setShortcut] = useState('⌘K');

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

  const results = useMemo(() => {
    const term = query.trim();
    if (!term) return [];
    return items.filter((item) => item.label.includes(term)).slice(0, 8);
  }, [query, items]);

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

  function go(href: string) {
    setQuery('');
    setOpen(false);
    inputRef.current?.blur();
    router.push(href);
  }

  const expanded = open && results.length > 0;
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
        aria-activedescendant={expanded ? optionId(active) : undefined}
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          setActive(0);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' && results.length) {
            event.preventDefault();
            setOpen(true);
            setActive((current) => (current + 1) % results.length);
          }
          if (event.key === 'ArrowUp' && results.length) {
            event.preventDefault();
            setActive((current) => (current - 1 + results.length) % results.length);
          }
          if (event.key === 'Enter' && results[active]) go(results[active].href);
          if (event.key === 'Escape') setOpen(false);
        }}
        placeholder="انتقل إلى قسم…"
        aria-label="انتقل إلى قسم في اللوحة"
        className="min-h-11 w-full rounded-lg border border-border bg-surface ps-9 pe-14 text-sm focus-visible:ring-2 focus-visible:ring-ring"
      />
      <kbd
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 end-3 my-auto h-6 rounded border border-border px-1.5 text-xs leading-6 text-muted"
        dir="ltr"
      >
        {shortcut}
      </kbd>
      {expanded ? (
        <ul
          id={listId}
          role="listbox"
          className="absolute inset-x-0 top-full z-30 mt-1 overflow-hidden rounded-lg border border-border bg-surface shadow-card"
        >
          {/* النتائج تظهر متتابعة (Search → results): العين تتبع ترتيبها */}
          {results.map((item, index) => (
            <li
              key={item.href}
              id={optionId(index)}
              role="option"
              aria-selected={index === active}
              className="motion-safe:animate-fade-up"
              style={{ animationDelay: `${Math.min(index, 8) * 35}ms` }}
            >
              <button
                type="button"
                tabIndex={-1}
                // mousedown يسبق blur فلا يُغلق قبل التنقّل
                onMouseDown={(event) => {
                  event.preventDefault();
                  go(item.href);
                }}
                onMouseEnter={() => setActive(index)}
                className={`flex min-h-11 w-full items-center px-3 text-start text-sm text-foreground ${
                  index === active ? 'bg-surface-hover' : ''
                }`}
              >
                {item.label}
              </button>
            </li>
          ))}
        </ul>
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
    <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b border-border bg-background/90 px-4 backdrop-blur">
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
            <span className="absolute end-1 top-1 grid min-w-5 place-items-center rounded-full bg-danger px-1 text-xs font-semibold leading-5 text-white">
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
    </header>
  );
}
