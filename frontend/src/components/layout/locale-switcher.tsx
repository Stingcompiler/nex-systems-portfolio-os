'use client';

import { Languages } from 'lucide-react';
import { useLocale } from 'next-intl';
import { useTransition } from 'react';

import { localeSwitchHref } from '@/lib/i18n/locale-href';
import { usePathname, useRouter } from '@/lib/i18n/navigation';
import type { Locale } from '@/lib/i18n/routing';

/**
 * يبدّل اللغة مع البقاء في نفس الصفحة ونفس المعاملات.
 * التخزين يتولاه next-intl عبر كوكي NEXT_LOCALE.
 */
export function LocaleSwitcher({ compact = false }: { compact?: boolean }) {
  const locale = useLocale() as Locale;
  const pathname = usePathname();
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const target: Locale = locale === 'ar' ? 'en' : 'ar';

  function switchLocale() {
    // المعاملات والمقطع تُقرأ لحظة النقر من شريط العنوان: مرشّح المشاريع
    // (`?sector=`) وخدمة الطلب (`?service=`) يبقيان بعد التبديل. القراءة هنا
    // لا عبر useSearchParams كي لا تُجبَر الترويسة على حدّ Suspense
    const href = localeSwitchHref(pathname, window.location.search, window.location.hash);
    startTransition(() => {
      router.replace(href, { locale: target });
    });
  }

  // اسم اللغة الهدف بلغتها — الأيقونة وحدها لا تقول إلى أي لغة سيتحوّل الموقع
  const targetName = target === 'ar' ? 'العربية' : 'English';
  // الزر كله بـ lang الهدف، فالاسم المتاح بلغة الهدف كاملًا — «اللغة»
  // بلغة الصفحة مع اسم بلغة أخرى كان يُنطق بلغة خاطئة نصفه
  const targetLabel = target === 'ar' ? 'اللغة: العربية' : 'Language: English';

  return (
    <button
      type="button"
      onClick={switchLocale}
      disabled={isPending}
      lang={target}
      aria-label={targetLabel}
      title={targetName}
      className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-sm font-medium text-muted transition-colors duration-fast hover:bg-surface-hover hover:text-foreground disabled:opacity-60"
    >
      {/* الشريط: رمز اللغة مختصرًا (EN / ع)؛ الدرج: الاسم كاملًا بأيقونته */}
      {compact ? (
        target === 'ar' ? 'ع' : 'EN'
      ) : (
        <>
          <Languages className="size-4" aria-hidden="true" />
          {targetName}
        </>
      )}
    </button>
  );
}
