import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin('./src/lib/i18n/request.ts');

/**
 * المفاتيح التي تحتاجها الواجهة فقط.
 *
 * الإعدادات موحّدة في ملف `.env` واحد بجذر المستودع، لكن لا يُحمَّل منه
 * إلا هذه المفاتيح: مفتاح Django السري وكلمة مرور قاعدة البيانات وبيانات
 * SMTP يجب ألا تدخل عملية Node أصلًا.
 */
const FRONTEND_ENV_KEYS = [
  'NEXT_PUBLIC_SITE_URL',
  'NEXT_PUBLIC_API_URL',
  'INTERNAL_API_URL',
  'BACKEND_ORIGIN',
  'REVALIDATE_SECRET',
];

function loadRootEnv() {
  const here = dirname(fileURLToPath(import.meta.url));
  const envPath = resolve(here, '..', '.env');
  if (!existsSync(envPath)) return;

  for (const rawLine of readFileSync(envPath, 'utf8').split('\n')) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;

    const separator = line.indexOf('=');
    if (separator === -1) continue;

    const key = line.slice(0, separator).trim();
    if (!FRONTEND_ENV_KEYS.includes(key)) continue;
    // متغيّر معرّف مسبقًا في البيئة يتقدّم على الملف
    if (process.env[key] !== undefined) continue;

    process.env[key] = line
      .slice(separator + 1)
      .trim()
      .replace(/^["']|["']$/g, '');
  }
}

loadRootEnv();

const backendOrigin = process.env.BACKEND_ORIGIN ?? 'http://127.0.0.1:8000';

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,

  // خادم Django التطويري (المستخدم وقت البناء المحلي) أحادي الخيط عمليًا،
  // فتقييد تزامن التوليد الثابت يمنع إغراقه. الإنتاج يبني خلف gunicorn
  // متعدد العمّال فلا يتأثر بهذا السقف.
  experimental: {
    staticGenerationMaxConcurrency: 8,
    staticGenerationRetryCount: 3,
    // يستورد أيقونات lucide المستخدمة فقط بدل حزمة الأيقونات كاملة —
    // يقلّل عدد الوحدات المُترجَمة لكل مسار في التطوير والإنتاج معًا.
    optimizePackageImports: ['lucide-react'],
    // الأنماط تُدرَج في الصفحة بدل ثلاثة ملفات منفصلة. حجمها مجتمعة
    // نحو 11 كيلوبايت مضغوطة، لكنها كانت ثلاث رحلات حاجبة للعرض —
    // والرحلة نفسها لا حجمها هي ما يكلّف على شبكات الجوال.
    inlineCss: true,
    // مهلة الوكيل إلى Django (الافتراضي 30 ثانية) — إنشاء نسخة احتياطية أو
    // استعادتها مع وسائط كثيرة قد يتجاوزها فيقطعها Next وDjango مستمر.
    // أطول قليلًا من --timeout 120 في Gunicorn كي يكون هو الحدّ الفعلي.
    proxyTimeout: 150_000,
  },

  // مسارات Django تنتهي بشرطة مائلة. إعادة التوجيه التلقائية في Next كانت
  // تحوّل /api/v1/health/ إلى /api/v1/health قبل إعادة الكتابة، فينكسر
  // النداء (وطلبات POST خاصة لا يعالجها APPEND_SLASH في Django).
  // إعادة توجيه صفحات الموقع تتم في middleware بدلًا من ذلك.
  skipTrailingSlashRedirect: true,

  // مبدأ الأصل الواحد: المتصفح لا يعرف إلا نطاق Next.js.
  // في الإنتاج يقوم Nginx بنفس التوجيه، فسلوك التطوير مطابق للإنتاج.
  async rewrites() {
    return [
      // الشرطة المائلة تُعاد صراحةً: Next يجرّدها من المسار قبل إعادة الكتابة،
      // فيصل Django مسارًا ناقصًا ويردّ بتحويل 301 يكسر النداء.
      { source: '/api/:path*', destination: `${backendOrigin}/api/:path*/` },
      // لا إعادة كتابة لـ /admin (L1-008): لوحة Django بلا نماذج مسجّلة ولا قفل
      // دخول، فكانت طريقًا عامًا لتخمين كلمات المرور يتجاوز قفل الـAPI. تبقى
      // على منفذ Django الداخلي (127.0.0.1:8000) للطوارئ من داخل الخادم.

      // الملفات تُمرَّر كما هي — إضافة شرطة إليها تكسر أسماءها
      { source: '/media/:path*', destination: `${backendOrigin}/media/:path*` },
      { source: '/static/:path*', destination: `${backendOrigin}/static/:path*` },
    ];
  },

  // لا تحسين صور في الخادم: Django يولّد WebP عند الرفع (webp_version)
  // ويقدّمه عبر /media، فمعالجة sharp داخل عملية Node كانت تكرارًا يكلّف
  // ذروات ذاكرة بمئة ميغابايت وأكثر في حاوية حدّها 512MB.
  // الأحجام المتعددة لـ srcset يولّدها Django أيضًا (MediaFile.variants)
  // ويرسمها CoverImage بـ <img srcset> — لا حاجة إلى محمّل Next.
  images: {
    unoptimized: true,
  },

  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'X-Frame-Options', value: 'DENY' },
        ],
      },
    ];
  },
};

export default withNextIntl(nextConfig);
