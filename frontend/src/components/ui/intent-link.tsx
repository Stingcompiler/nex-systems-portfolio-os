'use client';

import { useState, type ComponentProps } from 'react';

import { Link } from '@/lib/i18n/navigation';

/**
 * رابط ثانوي يُجلب مسبقًا عند القصد لا عند الظهور.
 *
 * `<Link>` يجلب كل مسار يدخل الشاشة: كل صفحة ثابتة نحو 34KB مضغوطة (أنماطها
 * مدرجة فيها — `inlineCss`)، فكانت زيارة الرئيسية على الجوال تنزّل أربع
 * صفحات لم يطلبها الزائر وتتجاوز ميزانية 500KB (LANDING §4، شبكة low).
 * هنا يبدأ الجلب عند أول إشارة قصد — مرور المؤشر أو اللمس أو التركيز — فيسبق
 * النقرة ولا يكلّف من لم يقصد الرابط شيئًا.
 *
 * للروابط الثانوية فقط. الإجراء الرئيسي («ابدأ مشروعك») يبقى `<Link>` عاديًا
 * يُجلب عند الظهور.
 */
export function IntentLink({
  onPointerEnter,
  onTouchStart,
  onFocus,
  ...props
}: Omit<ComponentProps<typeof Link>, 'prefetch'>) {
  const [intent, setIntent] = useState(false);

  return (
    <Link
      {...props}
      // null = سلوك Next الافتراضي (جلب فوري لرابط ظاهر)؛ false = لا جلب
      prefetch={intent ? null : false}
      onPointerEnter={(event) => {
        setIntent(true);
        onPointerEnter?.(event);
      }}
      onTouchStart={(event) => {
        setIntent(true);
        onTouchStart?.(event);
      }}
      onFocus={(event) => {
        setIntent(true);
        onFocus?.(event);
      }}
    />
  );
}
