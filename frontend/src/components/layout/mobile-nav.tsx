'use client';

import { ArrowLeft, ArrowRight, ChevronDown, Menu, X } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { LocaleSwitcher } from '@/components/layout/locale-switcher';
import { MemberMenu } from '@/components/layout/member-menu';
import { isActivePath, type NavLinkItem } from '@/components/layout/nav-links';
import type { SectorLink } from '@/components/layout/sectors-menu';
import { ThemeToggle } from '@/components/layout/theme-toggle';
import { sectorIcon } from '@/lib/constants/sector-icons';
import { Link, usePathname } from '@/lib/i18n/navigation';
import { cn } from '@/lib/utils/cn';

export function MobileNav({
  items,
  secondaryItems = [],
  sectors = [],
}: {
  items: NavLinkItem[];
  /** روابط التذييل الأهم — على الهاتف التذييل بعيد جدًا عن القائمة */
  secondaryItems?: NavLinkItem[];
  /** «لأي قطاع؟» أعلى الدرج: أول سؤال للعميل قبل صفحات الموقع */
  sectors?: SectorLink[];
}) {
  const t = useTranslations('nav');
  const locale = useLocale();
  const [open, setOpen] = useState(false);
  // الإغلاق على مرحلتين: الدرج ينزلق خارجًا ثم يُزال من الصفحة
  const [closing, setClosing] = useState(false);
  // أيقونة الزر تدور عند التبديل فقط، لا عند أول تحميل للصفحة
  const [toggled, setToggled] = useState(false);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [mounted, setMounted] = useState(false);
  const pathname = usePathname();
  const panelRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => setMounted(true), []);
  useEffect(
    () => () => {
      if (closeTimer.current) clearTimeout(closeTimer.current);
    },
    [],
  );

  const close = () => {
    if (!open || closing) return;
    setToggled(true);
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setOpen(false);
      return;
    }
    setClosing(true);
    closeTimer.current = setTimeout(() => {
      closeTimer.current = null;
      setOpen(false);
      setClosing(false);
    }, 200);
  };

  /** إغلاق بلا حركة: يلغي أي إغلاق متحرك معلّق ويزيل الدرج فورًا. */
  const closeNow = () => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    closeTimer.current = null;
    setOpen(false);
    setClosing(false);
  };

  // إغلاق فوري عند الانتقال إلى صفحة أخرى — الصفحة الجديدة تدخل بحركتها
  useEffect(() => {
    closeNow();
  }, [pathname]);

  // عند عرض سطح المكتب يختفي الدرج بـ `lg:hidden` لكنه يبقى مفتوحًا في الحالة:
  // كان حاصر التركيز يعترض Tab وقفل التمرير باقيًا والصفحة بلا درج مرئي.
  // يُغلق هنا فورًا، ويُنقل التركيز من عنصر صار مخفيًا إلى أول عنصر ظاهر في الترويسة
  useEffect(() => {
    if (!open) return;
    const desktop = window.matchMedia('(min-width: 1024px)');

    function release() {
      if (!desktop.matches) return;
      closeNow();
      const header = triggerRef.current?.closest('header') ?? document;
      const visible = Array.from(
        header.querySelectorAll<HTMLElement>('a[href], button:not([disabled])'),
      ).find((element) => element.getClientRects().length > 0);
      visible?.focus();
    }

    release();
    desktop.addEventListener('change', release);
    return () => desktop.removeEventListener('change', release);
  }, [open]);

  // Esc للإغلاق، ومنع تمرير الخلفية، وإعادة التركيز إلى الزر
  useEffect(() => {
    if (!open) return;

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        close();
        triggerRef.current?.focus();
        return;
      }

      // حصر التركيز داخل الدرج: Tab من آخر عنصر يعود إلى أوله والعكس،
      // فلا يتسرّب التركيز إلى صفحة مغطاة لا يراها المستخدم
      // أثناء حركة الإغلاق لا حصر: التركيز عاد إلى الزر والدرج في طريقه للزوال
      if (event.key !== 'Tab' || !panelRef.current || closeTimer.current) return;
      const focusable = Array.from(
        panelRef.current.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      );
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;
      if (event.shiftKey && (active === first || !panelRef.current.contains(active))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || !panelRef.current.contains(active))) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener('keydown', onKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    panelRef.current?.querySelector<HTMLElement>('a, button')?.focus();

    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [open]);

  // الدرج يفتح من جهة البداية، فالسهم يشير إلى الخارج بحسب الاتجاه
  const AwayArrow = locale === 'ar' ? ArrowLeft : ArrowRight;

  /*
    الدرج يُركَّب على <body> عبر portal ولا يبقى داخل الترويسة:
    الترويسة تحمل backdrop-blur، و backdrop-filter يجعل العنصر كتلة
    احتواء لأي سليل ثابت — فكان `inset-y-0` يُحسب على ارتفاع الترويسة
    (64px) لا على الشاشة، ويتقلّص الدرج إلى شريط.
  */
  const drawer = (
    <>
      <div
        className={cn(
          'fixed inset-0 z-40 bg-background/70 backdrop-blur-sm lg:hidden',
          closing ? 'motion-safe:animate-fade-out' : 'motion-safe:animate-fade-in',
        )}
        onClick={close}
        aria-hidden="true"
      />

      {/*
        درج جانبي بارتفاع الشاشة بدل قائمة منسدلة من الأعلى: الروابط
        الرئيسية ثم الثانوية بمساحات لمس مريحة، والدرج يمرّر محتواه
        بينما تبقى الخلفية ثابتة.
      */}
      <div
        id="mobile-nav-panel"
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={t('menu')}
        // كل رابط في الدرج يغلقه، ومنها رابط الصفحة الحالية: المسار لا يتغير
        // معه فلا يغلقه مراقب المسار، وكان الدرج يبقى فوق الصفحة التي طُلبت
        onClick={(event) => {
          if (!(event.target as Element).closest('a[href]')) return;
          close();
          triggerRef.current?.focus();
        }}
        className={cn(
          'fixed inset-y-0 start-0 z-50 flex w-[min(20rem,85vw)] flex-col',
          'border-e border-border bg-surface shadow-card lg:hidden',
          // ينزلق من جهة البداية ويعود إليها: يسار في الإنجليزية ويمين في العربية
          closing
            ? 'motion-safe:ltr:animate-drawer-out-left motion-safe:rtl:animate-drawer-out-right'
            : 'motion-safe:ltr:animate-drawer-in-left motion-safe:rtl:animate-drawer-in-right',
        )}
      >
        <div className="flex h-16 shrink-0 items-center justify-between border-b border-border px-4">
          <span className="text-sm font-semibold text-muted">{t('menu')}</span>
          <button
            type="button"
            onClick={() => {
              close();
              triggerRef.current?.focus();
            }}
            aria-label={t('closeMenu')}
            className="inline-flex size-11 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface-hover hover:text-foreground"
          >
            <X className="size-5" aria-hidden="true" />
          </button>
        </div>

        <nav aria-label={t('menu')} className="min-h-0 flex-1 overflow-y-auto p-3">
          <ul className="flex flex-col gap-0.5">
            {items.map((item, index) => {
              const active = isActivePath(pathname, item.href);
              return (
                <li
                  key={item.href}
                  className="motion-safe:animate-fade-up"
                  // تتابع قصير (≤ 200ms للقائمة كلها): المحتوى يظهر مع الدرج لا بعده
                  style={{ animationDelay: `${40 + index * 25}ms` }}
                >
                  <Link
                    href={item.href}
                    aria-current={active ? 'page' : undefined}
                    className={cn(
                      'flex min-h-11 items-center justify-between gap-3 rounded-lg px-3',
                      'text-base font-medium transition-colors',
                      active
                        ? 'bg-primary-soft text-primary'
                        : 'text-foreground hover:bg-surface-hover',
                    )}
                  >
                    {item.label}
                    <AwayArrow
                      className={cn('size-4 shrink-0', active ? 'opacity-70' : 'opacity-0')}
                      aria-hidden="true"
                    />
                  </Link>
                </li>
              );
            })}
          </ul>

          {/* القطاعات بعد الروابط الأساسية، مطويّة: ستة بنود قبل «أعمالنا» كانت
              تؤخر ما يبحث عنه أغلب الزوار. تُفتح وحدها على صفحة حل قطاعي */}
          {sectors.length ? (
            <details
              className="group mt-3 border-t border-border pt-3"
              open={pathname.includes('/solutions') || undefined}
            >
              <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded-lg px-3 text-base font-medium hover:bg-surface-hover [&::-webkit-details-marker]:hidden">
                {t('sectorsMenu')}
                <ChevronDown
                  className="size-4 shrink-0 text-muted transition-transform group-open:rotate-180 motion-reduce:transition-none"
                  aria-hidden="true"
                />
              </summary>
              {/* عمود واحد: الدرج ضيق (~300px) فيلتف الاسم في عمودين على ثلاثة أسطر */}
              <ul className="mt-1 flex flex-col gap-0.5">
                {sectors.map((sector) => {
                  const Icon = sectorIcon(sector.slug, sector.sector);
                  const href = `/solutions/${sector.slug}`;
                  const active = isActivePath(pathname, href);
                  return (
                    <li key={sector.slug}>
                      <Link
                        href={href}
                        aria-current={active ? 'page' : undefined}
                        className={cn(
                          'flex min-h-11 items-center gap-3 rounded-lg px-3 py-1.5 text-sm font-medium leading-snug',
                          active ? 'bg-primary-soft text-primary' : 'hover:bg-surface-hover',
                        )}
                      >
                        <Icon className="size-4 shrink-0 text-primary" aria-hidden="true" />
                        {sector.label}
                      </Link>
                    </li>
                  );
                })}
              </ul>
              <Link
                href="/solutions"
                className="mt-1 flex min-h-11 items-center px-3 text-sm font-medium text-primary hover:underline"
              >
                {t('allSolutions')}
              </Link>
            </details>
          ) : null}

          {/* سطر هادئ لعميل قائم: تواصل ومتابعة طلب — لا بوزن صفحات الموقع */}
          {secondaryItems.length ? (
            <ul className="mt-3 flex flex-wrap gap-x-1 border-t border-border pt-3">
              {secondaryItems.map((item) => {
                const active = isActivePath(pathname, item.href);
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      aria-current={active ? 'page' : undefined}
                      className={cn(
                        'inline-flex min-h-11 items-center rounded-lg px-3 text-sm transition-colors',
                        active
                          ? 'bg-primary-soft font-medium text-primary'
                          : 'text-foreground/80 hover:bg-surface-hover hover:text-foreground',
                      )}
                    >
                      {item.label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : null}
        </nav>

        {/* أدوات العميل القائم في سطر واحد. لا «ابدأ مشروعك» هنا: زر «ابدأ»
            ظاهر في الشريط فوق الدرج مباشرة */}
        <div className="flex shrink-0 items-center justify-between gap-1 border-t border-border p-3">
          <MemberMenu labelled />
          <div className="flex items-center gap-1">
            <ThemeToggle />
            <LocaleSwitcher />
          </div>
        </div>
      </div>
    </>
  );

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => {
          if (open) {
            close();
          } else {
            setToggled(true);
            setOpen(true);
          }
        }}
        aria-expanded={open}
        aria-controls="mobile-nav-panel"
        aria-label={open ? t('closeMenu') : t('openMenu')}
        className="inline-flex size-11 items-center justify-center rounded-lg text-foreground transition-colors hover:bg-surface-hover lg:hidden"
      >
        {/* المفتاح يعيد تركيب الأيقونة عند كل تبديل فتدور ربع لفة إلى شكلها الجديد */}
        {open && !closing ? (
          <X
            key="close"
            className={cn('size-5', toggled && 'motion-safe:animate-icon-in')}
            aria-hidden="true"
          />
        ) : (
          <Menu
            key="open"
            className={cn('size-5', toggled && 'motion-safe:animate-icon-in')}
            aria-hidden="true"
          />
        )}
      </button>

      {mounted && open ? createPortal(drawer, document.body) : null}
    </>
  );
}
