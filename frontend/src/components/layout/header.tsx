import { getLocale, getTranslations } from 'next-intl/server';

import { LocaleSwitcher } from '@/components/layout/locale-switcher';
import { MemberMenu } from '@/components/layout/member-menu';
import { MobileNav } from '@/components/layout/mobile-nav';
import { NavLinks } from '@/components/layout/nav-links';
import { ScrollHeader } from '@/components/layout/scroll-header';
import { SectorsMenu } from '@/components/layout/sectors-menu';
import { SiteMark } from '@/components/layout/site-mark';
import { ThemeToggle } from '@/components/layout/theme-toggle';
import { ButtonLink } from '@/components/ui/button';
import { WhatsAppIcon } from '@/components/ui/whatsapp-icon';
import { Container } from '@/components/ui/container';
import { getSolutions } from '@/lib/api/queries';
import { focusOnly } from '@/lib/constants/focus';
import type { SiteSettings } from '@/lib/api/types';
import type { Locale } from '@/lib/i18n/routing';
import { cn } from '@/lib/utils/cn';
import { whatsappLink } from '@/lib/utils/format';
import { Link } from '@/lib/i18n/navigation';
import { MAIN_NAV, MOBILE_SECONDARY_NAV } from '@/lib/constants/nav';
import { SITE_NAME_FALLBACK } from '@/lib/constants/site';

export async function Header({ settings }: { settings: SiteSettings | null }) {
  const locale = (await getLocale()) as Locale;
  const [t, solutions] = await Promise.all([
    getTranslations('nav'),
    getSolutions(locale, { page_size: 50 }),
  ]);
  // قطاعات التركيز وحدها وبترتيبه: التعليم، ثم الصيدليات والمتاجر والمنظمات
  const sectors = focusOnly(solutions.results)
    .slice(0, 6)
    .map((solution) => ({
      slug: solution.slug,
      sector: solution.sector,
      label: solution.title,
    }));
  const whatsapp = settings?.whatsapp
    ? whatsappLink(settings.whatsapp, settings.whatsapp_default_message)
    : '';
  const items = MAIN_NAV.map((item) => ({ href: item.href, label: t(item.key) }));
  const secondaryItems = MOBILE_SECONDARY_NAV.map((item) => ({
    href: item.href,
    label: t(item.key),
  }));

  return (
    <ScrollHeader
      className={cn(
        // glass-bar: عتامة rest (0.75) فوق البطل وsolid (0.9) بعد التمرير، وتغبيش
        // 12px مشبَّع بدل 24px — يُعاد رسمه مع كل إطار تمرير على الهواتف الضعيفة
        'glass-bar sticky top-0 z-30 border-b border-border/40',
        'transition-[background-color,border-color,box-shadow] duration-300 ease-out',
        'data-[scrolled=true]:border-border/70 data-[scrolled=true]:shadow-[0_6px_20px_-12px_rgb(15_23_42/0.25)]',
        'dark:data-[scrolled=true]:shadow-[inset_0_-1px_0_rgb(255_255_255/0.04),0_6px_20px_-12px_rgb(0_0_0/0.5)]',
      )}
    >
      <Container className="flex h-16 items-center gap-3 sm:gap-6">
        <Link
          href="/"
          className="flex min-h-11 shrink-0 items-center gap-2 sm:gap-3"
          aria-label={settings?.site_name || SITE_NAME_FALLBACK}
        >
          <SiteMark settings={settings} />
          {/* اسم الموقع بخط العناوين وبحجم يليق بعلامة لا برابط:
              كان بخط الجسم و18px فبدا بندًا في القائمة */}
          {/* الهاتف: شريط 360px يحمل الشعار وواتساب و«ابدأ» والقائمة — بخط أصغر
              قليلًا يتسع بلا تجاوز يهزّ الصفحة أفقيًا، ودون 360px تكفي العلامة */}
          <span className="font-heading text-lg font-bold max-[359px]:sr-only ltr:tracking-tight sm:text-[1.375rem]">
            {settings?.site_name || SITE_NAME_FALLBACK}
          </span>
        </Link>

        {/* «المنتجات» ثم «حلول لقطاعك» ثم بقية الروابط، من 1024px؛ الدرج يغطي ما دونها */}
        <nav
          aria-label={t('menu')}
          className="hidden min-w-0 flex-1 items-center justify-center gap-1 lg:flex"
        >
          <NavLinks items={items.slice(0, 1)} />
          {sectors.length ? (
            <SectorsMenu label={t('sectorsMenu')} sectors={sectors} allLabel={t('allSolutions')} />
          ) : null}
          <NavLinks items={items.slice(1)} />
        </nav>

        {/* أدوات الزائر: المظهر (بتلميح يسمّيه)، اللغة مختصرة، والحساب لمن سجّل
            دخوله. دخول العملاء في التذييل والدرج */}
        <div className="ms-auto flex items-center gap-1">
          <div className="hidden sm:flex sm:items-center sm:gap-1">
            <ThemeToggle />
            <LocaleSwitcher compact />
            <MemberMenu hideWhenLoggedOut />
          </div>
          {whatsapp ? (
            <>
              <a
                href={whatsapp}
                target="_blank"
                rel="noopener noreferrer"
                className="hidden min-h-9 items-center gap-1.5 rounded-lg border border-border-strong px-3 text-sm font-medium text-foreground transition-colors hover:border-success/50 hover:text-success md:inline-flex"
              >
                <WhatsAppIcon className="size-4 text-[#25D366]" />
                {t('whatsapp')}
              </a>
              <a
                href={whatsapp}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={t('whatsappAria')}
                title={t('whatsappAria')}
                // زر أيقونة بلا نص: أخضر واتساب (#25D366) يبلغ 1.86∶1 على الترويسة
                // الفاتحة، ودون 3∶1 لا يُرى الزر (WCAG 1.4.11). success يبقى أخضر
                // ويبلغ ≈4.9∶1 فاتحًا و≈10∶1 داكنًا. الأزرار ذات النص تحتفظ بلون العلامة
                className="inline-flex size-11 items-center justify-center rounded-lg text-success transition-colors hover:bg-success-soft md:hidden"
              >
                <WhatsAppIcon className="size-6" />
              </a>
            </>
          ) : null}
          <ButtonLink
            href="/request-quote"
            size="sm"
            className="hidden shadow-brand sm:inline-flex"
          >
            {t('requestQuote')}
          </ButtonLink>
          {/* الجوال: زر «ابدأ» ظاهر دائمًا — الزائر المقتنع في منتصف الصفحة
              كان لا يجده إلا داخل القائمة */}
          <ButtonLink href="/request-quote" size="sm" className="shadow-brand sm:hidden">
            {t('requestQuoteShort')}
          </ButtonLink>
          <MobileNav items={items} secondaryItems={secondaryItems} sectors={sectors} />
        </div>
      </Container>
    </ScrollHeader>
  );
}
