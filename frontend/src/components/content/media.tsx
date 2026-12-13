import type { CSSProperties } from 'react';

import type { MediaRef } from '@/lib/api/types';
import { cn } from '@/lib/utils/cn';

/** الصورة «طولية» حين يزيد ارتفاعها على عرضها بهذه النسبة. */
const PORTRAIT_THRESHOLD = 1.2;

/**
 * صورة غلاف.
 *
 * الأبعاد الصريحة تمنع القفز البصري (CLS)، والغياب يعرض بديلًا هادئًا
 * بدل فراغ أبيض — الصور تُضاف من لوحة التحكم لاحقًا.
 *
 * `fit="contain"` للقطات الشاشة: القص يبتر الواجهات ويخفي ما يُفترض أن
 * تُظهره اللقطة. `natural` يلغي النسبة الثابتة ويعتمد أبعاد الصورة نفسها،
 * فلا قص ولا أشرطة فارغة.
 *
 * اللقطة الطولية (لقطة هاتف) استثناء من الاثنين: في إطار عريض تصير شريطًا
 * رفيعًا مع `contain`، وعمودًا بطول الصفحة مع `natural`. تُملأ الإطارَ
 * وتُعرض من أعلاها حيث العنوان وأول الواجهة.
 *
 * `<img>` عادي لا `next/image`: تحسين الصور في Node معطّل (ذاكرة الحاوية)،
 * فكان `next/image` يرسل الملف الكامل بلا srcset. Django يولّد نسخًا بعرض
 * محدود (`media.srcset`) والمتصفح يختار منها حسب `sizes` وكثافة الشاشة.
 * بلا نسخ (صورة صغيرة، SVG، أو لم تُملأ بعد) يبقى `url` وحده كما كان.
 * `sizes` يجب أن يصف عرض العرض الفعلي: المبالغة فيه تجلب نسخة أكبر.
 */
export function CoverImage({
  media,
  alt,
  className,
  ratio = 'aspect-[16/10]',
  natural = false,
  fit = 'cover',
  priority = false,
  // دون 640px تملأ البطاقة الحاوية ناقص حشوتها (px-4 = 2rem للجانبين)
  sizes = '(max-width: 640px) calc(100vw - 2rem), (max-width: 1024px) 50vw, 33vw',
}: {
  media: MediaRef | null | undefined;
  alt: string;
  className?: string;
  ratio?: string;
  natural?: boolean;
  fit?: 'cover' | 'contain';
  priority?: boolean;
  sizes?: string;
}) {
  const portrait = Boolean(
    media?.width && media.height && media.height > media.width * PORTRAIT_THRESHOLD,
  );
  const contain = fit === 'contain' && !portrait;

  // النسبة الطبيعية تحتاج بعدين معلومين؛ وإلا نعود إلى النسبة الثابتة
  const intrinsic =
    natural && !portrait && media?.width && media.height
      ? ({ aspectRatio: `${media.width} / ${media.height}` } as CSSProperties)
      : undefined;

  const srcSet = media?.srcset?.length
    ? media.srcset.map((variant) => `${variant.url} ${variant.width}w`).join(', ')
    : undefined;

  // لا preload(): من مكوّن خادم يُعاد تشغيله في المتصفح عبر حمولة RSC رابطًا
  // جديدًا يقيّمه Chrome بعرض 100vw فيجلب نسخة ثانية أكبر. الصورة في HTML
  // الخادم أصلًا، و`fetchPriority="high"` مع `loading="eager"` يكفيان.

  return (
    <div
      className={cn(
        'relative w-full overflow-hidden rounded bg-surface-hover',
        intrinsic ? null : ratio,
        className,
      )}
      style={intrinsic}
    >
      {media?.url ? (
        // sizes ثم srcSet ثم src أخيرًا، كما يفعل next/image: عند إنشاء
        // العنصر في المتصفح يُختار المرشّح بعد معرفة sizes لا قبلها.
        // eslint-disable-next-line @next/next/no-img-element -- srcset من نسخ Django، انظر أعلاه
        <img
          sizes={srcSet ? sizes : undefined}
          srcSet={srcSet}
          alt={media.alt || alt}
          width={media.width ?? undefined}
          height={media.height ?? undefined}
          loading={priority ? 'eager' : 'lazy'}
          fetchPriority={priority ? 'high' : undefined}
          decoding="async"
          src={media.url}
          className={cn(
            'absolute inset-0 size-full text-transparent',
            contain ? 'object-contain' : 'object-cover',
            portrait ? 'object-top' : null,
            // الحشوة على الصورة نفسها: عنصر fill مطلق لا تُزيحه حشوة الأب.
            // تجعل الشريط الفارغ حول اللقطة يبدو إطارًا مقصودًا.
            contain && !intrinsic ? 'p-2 sm:p-3' : null,
          )}
        />
      ) : (
        <div
          aria-hidden="true"
          className="grid size-full place-items-center bg-gradient-to-br from-primary/10 to-accent/10"
        />
      )}
    </div>
  );
}

/**
 * شعار تقنية أحادي اللون.
 *
 * الشعار يُرسم قناعًا (`mask-image`) على خلفية بلون النص الحالي، لا صورةً:
 * فيرث لون سياقه — خافت في الحالة العادية، لون العلامة عند التحويم،
 * فاتح داخل القسم الداكن — بملف واحد للوضعين ودون نسختين. القناع يقبل
 * SVG أو PNG شفافًا؛ ألوان الملف الأصلية تُهمل عمدًا (الهوية أحادية).
 *
 * الاسم يبقى في DOM للقارئ الشاشي والفهرسة؛ الشعار زخرفة بصرية فقط.
 */
export function TechLogo({
  media,
  name,
  className,
}: {
  media: MediaRef | null;
  name: string;
  className?: string;
}) {
  if (!media) return null;

  return (
    <span
      role="img"
      aria-label={name}
      className={cn('inline-block shrink-0 bg-current', className)}
      style={
        {
          maskImage: `url("${media.url}")`,
          WebkitMaskImage: `url("${media.url}")`,
          maskRepeat: 'no-repeat',
          WebkitMaskRepeat: 'no-repeat',
          maskPosition: 'center',
          WebkitMaskPosition: 'center',
          maskSize: 'contain',
          WebkitMaskSize: 'contain',
        } as CSSProperties
      }
    />
  );
}
