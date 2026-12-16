import type { Config } from 'tailwindcss';

/**
 * كل الألوان تمر عبر متغيرات CSS دلالية معرّفة في globals.css.
 * التغييرات: درجات soft لكل لون دلالي [بند 4]،
 * وحذف lineHeight من مقاييس العناوين ليحكمها --line-height-heading حسب اللغة [بند 1].
 */
const config: Config = {
  darkMode: 'class',
  content: ['./src/**/*.{ts,tsx,mdx}'],
  theme: {
    extend: {
      colors: {
        background: 'rgb(var(--background) / <alpha-value>)',
        surface: 'rgb(var(--surface) / <alpha-value>)',
        'surface-hover': 'rgb(var(--surface-hover) / <alpha-value>)',
        foreground: 'rgb(var(--foreground) / <alpha-value>)',
        muted: 'rgb(var(--foreground-muted) / <alpha-value>)',
        border: {
          DEFAULT: 'rgb(var(--border) / <alpha-value>)',
          strong: 'rgb(var(--border-strong) / <alpha-value>)',
        },
        primary: {
          DEFAULT: 'rgb(var(--primary) / <alpha-value>)',
          foreground: 'rgb(var(--primary-foreground) / <alpha-value>)',
          soft: 'rgb(var(--primary-soft) / <alpha-value>)',
        },
        accent: {
          DEFAULT: 'rgb(var(--accent) / <alpha-value>)',
          soft: 'rgb(var(--accent-soft) / <alpha-value>)',
        },
        success: {
          DEFAULT: 'rgb(var(--success) / <alpha-value>)',
          foreground: 'rgb(var(--success-foreground) / <alpha-value>)',
          soft: 'rgb(var(--success-soft) / <alpha-value>)',
        },
        warning: {
          DEFAULT: 'rgb(var(--warning) / <alpha-value>)',
          soft: 'rgb(var(--warning-soft) / <alpha-value>)',
        },
        danger: {
          DEFAULT: 'rgb(var(--danger) / <alpha-value>)',
          foreground: 'rgb(var(--danger-foreground) / <alpha-value>)',
          soft: 'rgb(var(--danger-soft) / <alpha-value>)',
        },
        ring: 'rgb(var(--ring) / <alpha-value>)',
        focus: 'rgb(var(--focus) / <alpha-value>)',
        'surface-subtle': 'rgb(var(--surface-subtle) / <alpha-value>)',
        'text-secondary': 'rgb(var(--text-secondary) / <alpha-value>)',
        'text-disabled': 'rgb(var(--text-disabled) / <alpha-value>)',
        info: {
          DEFAULT: 'rgb(var(--info) / <alpha-value>)',
          soft: 'rgb(var(--info-soft) / <alpha-value>)',
        },
        pending: {
          DEFAULT: 'rgb(var(--pending) / <alpha-value>)',
          soft: 'rgb(var(--pending-soft) / <alpha-value>)',
          border: 'rgb(var(--pending-border) / <alpha-value>)',
        },
        chart: {
          1: 'rgb(var(--chart-1) / <alpha-value>)',
          2: 'rgb(var(--chart-2) / <alpha-value>)',
          3: 'rgb(var(--chart-3) / <alpha-value>)',
          4: 'rgb(var(--chart-4) / <alpha-value>)',
          5: 'rgb(var(--chart-5) / <alpha-value>)',
        },
        'brand-ink': 'rgb(var(--brand-ink) / <alpha-value>)',
      },
      fontFamily: {
        // D-0011: ثلاثة متغيرات فقط — --font-ui و--font-display و--font-mono
        // (الأخيران يرثان النص ما لم يُعتمد خط آخر)
        sans: ['var(--font-ui)', 'system-ui', 'sans-serif'],
        heading: ['var(--font-display, var(--font-ui))', 'system-ui', 'sans-serif'],
      },
      fontSize: {
        // مقياس Vezano (styles.css في المرجع) — h1 = 28px (25 على الهاتف)،
        // الجسم 16px، البطاقات 13px، الشارات 11–12px — عدا h2/h3 أدناه.
        // `display` هو h1 المرجع مرفوعًا درجة واحدة لعنوان البطل فقط، لأن
        // المرجع لا يملك بطلًا أصلًا؛ يقرأ --line-height-display.
        // بلا letterSpacing هنا: قيمة في الرمز تُطبَّق على العنصر نفسه فتتغلب
        // على `:lang(ar) { letter-spacing: 0 }` الموروثة وتكسر اتصال الحروف
        // العربية (قِيس: -0.64px على عنوان عربي). تباعد المرجع السالب
        // (-0.02em) يُطبَّق في globals.css على :lang(en) فقط.
        // أحجام صفحة الهبوط (LANDING.md §7) — للموقع العام فقط، لا للوحة:
        // عنوان البطل 30 على الجوال حتى 44 (المدى 36–56؛ خط العرض أعرض من Plex — D-0012)، عنوان القسم 24→32،
        // وفقرة البطل/القسم 15→18
        display: [
          'clamp(1.875rem, 1.8vw + 1.25rem, 2.75rem)',
          { lineHeight: 'var(--line-height-display)' },
        ],
        'section-title': [
          'clamp(1.5rem, 1vw + 1.2rem, 2rem)',
          { lineHeight: 'var(--line-height-heading)' },
        ],
        lead: ['clamp(0.9375rem, 0.3vw + 0.875rem, 1.125rem)', { lineHeight: '1.7' }],
        // بلا lineHeight — القاعدة في globals.css تقرأ var(--line-height-heading)
        h1: 'clamp(1.5625rem, 0.6vw + 1.35rem, 1.75rem)',
        // h2 و h3 مرفوعان عن المرجع: مقياسه للوحة تحكم مضغوطة، وعلى الموقع
        // كان عنوان البطاقة (14px) أصغر من وصفها (16px) وعنوان القسم (17px)
        // بالكاد فوق الجسم. الآن: قسم 22–24px، بطاقة 18px — تحت h1 (25–28px).
        h2: 'clamp(1.375rem, 0.4vw + 1.25rem, 1.5rem)',
        h3: '1.125rem',
        // مقدمات الأقسام
        'body-lg': ['1rem', { lineHeight: 'var(--line-height-body)' }],
        // نص البطاقات والجداول في المرجع
        card: ['0.8125rem', { lineHeight: '1.6' }],
        // التسميات الصغيرة (شارات، تواريخ، عناوين أعمدة)
        // 13px لا 12: بيانات المشاريع والخدمات كانت تُقرأ باهتة صغيرة (مراجعة 2026-11)
        label: ['0.8125rem', { lineHeight: '1.6' }],
        // سطر الجذب فوق عناوين الأقسام — بلا تباعد أحرف: يفصل الحروف العربية المتصلة
        eyebrow: ['0.875rem', { lineHeight: '1.25' }],
      },
      maxWidth: {
        content: '80rem',
        prose: '72ch',
      },
      // نصف القطر من المرجع: 10px للأزرار والحقول، 18px للبطاقات واللوحات
      borderRadius: {
        sm: '0.375rem',
        DEFAULT: '0.625rem',
        lg: '0.625rem',
        xl: '1.125rem',
      },
      boxShadow: {
        subtle: 'var(--shadow-sm)',
        card: 'var(--shadow-md)',
        elevated: 'var(--shadow-lg)',
        // الظل الملوّن للعناصر ذات خلفية العلامة (الأزرار، أيقونات الشعار)
        // — كان يُكتب بسبع صيغ يدوية مختلفة
        brand: 'var(--shadow-brand)',
        'brand-lg': 'var(--shadow-brand-lg)',
      },
      backgroundImage: {
        brand: 'var(--gradient-brand)',
      },
      transitionDuration: {
        fast: 'var(--duration-fast)',
        normal: 'var(--duration-normal)',
        slow: 'var(--duration-slow)',
      },
      keyframes: {
        // قائمة منسدلة: تنزل قليلًا من تحت زرها وتتضح — لا قفزة من العدم
        'menu-in': {
          from: { opacity: '0', transform: 'translateY(-6px) scale(0.98)' },
          to: { opacity: '1', transform: 'none' },
        },
        // درج الهاتف من جهة البداية: يسار في الإنجليزية ويمين في العربية
        'drawer-in-left': { from: { transform: 'translateX(-100%)' }, to: { transform: 'none' } },
        'drawer-out-left': { from: { transform: 'none' }, to: { transform: 'translateX(-100%)' } },
        'drawer-in-right': { from: { transform: 'translateX(100%)' }, to: { transform: 'none' } },
        'drawer-out-right': { from: { transform: 'none' }, to: { transform: 'translateX(100%)' } },
        'fade-in': { from: { opacity: '0' }, to: { opacity: '1' } },
        'fade-out': { from: { opacity: '1' }, to: { opacity: '0' } },
        // أيقونة القائمة ↔ الإغلاق: دوران ربع لفة مع الظهور
        'icon-in': {
          from: { opacity: '0', transform: 'rotate(-90deg) scale(0.6)' },
          to: { opacity: '1', transform: 'none' },
        },
        // دخول الصفحة عند التنقّل — أقصر وأهدأ من fade-up: يتكرر مع كل نقرة
        'page-in': {
          from: { opacity: '0', transform: 'translateY(8px)' },
          to: { opacity: '1', transform: 'none' },
        },
        'fade-up': {
          from: { opacity: '0', transform: 'translateY(12px)' },
          to: { opacity: '1', transform: 'translateY(0)' },
        },
        float: {
          '0%, 100%': { transform: 'translateY(0)' },
          '50%': { transform: 'translateY(-10px)' },
        },
        'float-reverse': {
          '0%, 100%': { transform: 'translateY(0)' },
          '50%': { transform: 'translateY(8px)' },
        },
        // الكلمة تصعد من خلف قناع (الأب overflow-hidden) — عنوان الرئيسية
        rise: {
          from: { transform: 'translateY(110%)' },
          to: { transform: 'translateY(0)' },
        },
        // رسم خط SVG: stroke-dasharray = طول المسار، يبدأ مخفيًا بالإزاحة نفسها
        draw: {
          from: { strokeDashoffset: 'var(--dash, 100)' },
          to: { strokeDashoffset: '0' },
        },
        pop: {
          '0%': { transform: 'scale(0.6)', opacity: '0' },
          '60%': { transform: 'scale(1.08)', opacity: '1' },
          '100%': { transform: 'scale(1)', opacity: '1' },
        },
        // قصاصة احتفال: الاتجاه والدوران من متغيرات العنصر نفسه
        confetti: {
          '0%': { transform: 'translate(0, 0) rotate(0deg)', opacity: '1' },
          '100%': {
            transform: 'translate(var(--x), var(--y)) rotate(var(--r))',
            opacity: '0',
          },
        },
        // عمود رسم بياني ينمو من القاعدة
        grow: {
          from: { transform: 'scaleY(0)' },
          to: { transform: 'scaleY(1)' },
        },
        // امتلاء شريط من البداية (يمين في العربية) — مراحل الطلب
        fill: {
          from: { transform: 'scaleX(0)' },
          to: { transform: 'scaleX(1)' },
        },
      },
      animation: {
        'menu-in': 'menu-in 180ms cubic-bezier(0.22, 1, 0.36, 1) both',
        'drawer-in-left': 'drawer-in-left 260ms cubic-bezier(0.22, 1, 0.36, 1) both',
        'drawer-out-left': 'drawer-out-left 200ms cubic-bezier(0.4, 0, 1, 1) both',
        'drawer-in-right': 'drawer-in-right 260ms cubic-bezier(0.22, 1, 0.36, 1) both',
        'drawer-out-right': 'drawer-out-right 200ms cubic-bezier(0.4, 0, 1, 1) both',
        'fade-in': 'fade-in 200ms ease-out both',
        'fade-out': 'fade-out 200ms ease-in both',
        'icon-in': 'icon-in 220ms cubic-bezier(0.22, 1, 0.36, 1) both',
        'page-in': 'page-in 380ms cubic-bezier(0.22, 1, 0.36, 1) backwards',
        'fade-up': 'fade-up var(--duration-normal) ease-out both',
        float: 'float 6s ease-in-out infinite',
        'float-reverse': 'float-reverse 7s ease-in-out infinite',
        // قصيرة: العنوان مقروء خلال ~0.4s لا ثانية (مراجعة 2026-11)
        rise: 'rise 320ms cubic-bezier(0.22, 1, 0.36, 1) both',
        draw: 'draw 500ms ease-out both',
        pop: 'pop 450ms cubic-bezier(0.34, 1.56, 0.64, 1) both',
        confetti: 'confetti 1100ms cubic-bezier(0.15, 0.6, 0.35, 1) both',
        fill: 'fill 450ms cubic-bezier(0.22, 1, 0.36, 1) both',
        grow: 'grow 600ms cubic-bezier(0.22, 1, 0.36, 1) both',
      },
    },
  },
  plugins: [],
};

export default config;
