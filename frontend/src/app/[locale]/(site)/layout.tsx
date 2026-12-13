import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Fragment, type ReactNode } from 'react';

import { Footer } from '@/components/layout/footer';
import { Header } from '@/components/layout/header';
import { SiteProviders } from '@/components/layout/site-providers';
import { getSiteSettings } from '@/lib/api/queries';
import { isLocale, type Locale } from '@/lib/i18n/routing';

/**
 * الصفحات تُخزَّن بعد أول توليد بدل بنائها لكل طلب.
 *
 * البناء عند كل طلب كان يعيد تصيير الصفحة كاملة ويجلب عشرات النقاط من
 * Django في كل زيارة، فتجاوزت الحاوية حدّ 512MB مرتين وصار الردّ ثوانيَ.
 * التخزين يعيد الصفحة جاهزة فيبقى العمل مرة كل نافذة لا مرة كل زائر.
 *
 * أما بيانات لحظة البناء — وهي سبب اللجوء إلى البناء عند الطلب — فتُبطَل
 * صراحةً عند إقلاع الحاوية في start.sh، فلا تُقدَّم صفحة مخبوزة فارغة.
 */
export const revalidate = 300;

export default async function SiteLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const resolvedLocale = (isLocale(locale) ? locale : 'ar') as Locale;
  const [settings, t] = await Promise.all([
    getSiteSettings(resolvedLocale),
    getTranslations('common'),
  ]);

  return (
    <SiteProviders>
      <div className="flex min-h-dvh flex-col">
        {/* أول عنصر قابل للتركيز في الصفحة */}
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:absolute focus:start-4 focus:top-4 focus:z-50 focus:rounded focus:bg-primary focus:px-4 focus:py-2 focus:text-primary-foreground"
        >
          {t('skipToContent')}
        </a>

        <Header settings={settings} />

        <main id="main" className="flex-1">
          {/* الغلاف المفتاحي يمنع خطأ الترطيب 418 المتقطع (أعمالنا خاصة):
              عنصر الصفحة الذي يمرّره Next هنا يحمل error.tsx (وحدة عميل تُحمَّل
              آخرًا)، فإن لم تصل بعد صار الابن «كسولًا» يعلّق React وهو يطابق
              <main> نفسه، وعند الإعادة يطالب بـ<main> من موضع أبنائه فيفشل
              الترطيب ويُعاد رسم الصفحة كلها. React 19.3 أصلح الإعادة، وNext 15
              يحمل 19.2. مع الغلاف يقع التعليق على عنصر بلا DOM فتصح الإعادة.
              المفتاح ضروري: Fragment بلا مفتاح يُذاب في <main> فيعود الخطأ.
              فحصه: npm run check:hydration */}
          <Fragment key="page">{children}</Fragment>
        </main>

        <Footer settings={settings} />

        {/* لا زر واتساب عائم: الشريط العلوي الثابت يحمله في كل صفحة — العائم
            كان يغطي المحتوى وأزرار أسفل الصفحة */}
      </div>
    </SiteProviders>
  );
}
