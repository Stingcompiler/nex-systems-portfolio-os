'use client';

import { Download, MonitorDown, Share, SquarePlus, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';

import { cn } from '@/lib/utils/cn';

/** حدث Chrome/Edge للتثبيت — غير معرَّف في أنواع TypeScript القياسية. */
interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

type Mode =
  | 'hidden'
  | 'prompt'
  | 'ios'
  | 'android-manual'
  | 'desktop-chromium'
  | 'desktop-safari'
  | 'desktop-unsupported'
  | 'installed';

declare global {
  interface Window {
    /** يحفظه InstallPromptScript قبل تحميل React */
    __installPrompt?: BeforeInstallPromptEvent | null;
  }
}

function isStandalone() {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

function detect(showOnDesktop: boolean): Mode {
  if (isStandalone()) return 'hidden';
  const ua = navigator.userAgent;
  // iPadOS يعرّف نفسه «Macintosh» مع شاشة لمس
  if (/iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && navigator.maxTouchPoints > 1)) {
    return 'ios';
  }
  if (/android/i.test(ua)) return 'android-manual';
  if (!showOnDesktop) return 'hidden';
  // الحاسوب: Chrome/Edge/Opera يثبّتون من شريط العنوان، وSafari ‏(macOS 14+)
  // من «ملف ← إضافة إلى Dock»، وFirefox لا يثبّت تطبيقات ويب على الحاسوب.
  if (/firefox|fxios/i.test(ua)) return 'desktop-unsupported';
  if (/chrome|chromium|edg\//i.test(ua)) return 'desktop-chromium';
  if (/safari/i.test(ua)) return 'desktop-safari';
  return 'desktop-unsupported';
}

/**
 * زر «ثبّت التطبيق» لشاشات الدخول.
 *
 * - Chrome/Edge (أندرويد والحاسوب): يلتقط `beforeinstallprompt` ويعرض نافذة
 *   التثبيت الأصلية بضغطة.
 * - iPhone/iPad: لا واجهة برمجية للتثبيت، فيعرض الخطوات بأيقونات Safari نفسها.
 * - أندرويد بمتصفح بلا الحدث (Firefox مثلًا): خطوات القائمة.
 * - الحاسوب مع `showOnDesktop` (دخول الموظفين): خطوات المتصفح نفسه حين لا
 *   يتاح الحدث — Chrome لا يطلقه إن كان التطبيق مثبّتًا أصلًا أو قبل تفاعل.
 * - مثبّت أصلًا (يعمل كتطبيق): لا يظهر شيء.
 */
export function InstallAppButton({
  className,
  showOnDesktop = false,
}: {
  className?: string;
  showOnDesktop?: boolean;
}) {
  const t = useTranslations('install');
  const [mode, setMode] = useState<Mode>('hidden');
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    setMode(detect(showOnDesktop));

    // الحدث يلتقطه InstallPromptScript مبكرًا؛ هنا نقرأ ما حُفظ أو ننتظر إعلانه
    const takeSaved = () => {
      const saved = window.__installPrompt;
      // المتصفح يعرض التثبيت: الزر يظهر في كل الأجهزة ما لم يكن يعمل كتطبيق
      if (saved && !isStandalone()) {
        setDeferred(saved);
        setMode('prompt');
      }
    };
    const onPrompt = (event: Event) => {
      // احتياط إن لم يُحمَّل السكربت: يمنع الشريط التلقائي ويحفظ الحدث
      event.preventDefault();
      window.__installPrompt = event as BeforeInstallPromptEvent;
      takeSaved();
    };
    const onInstalled = () => {
      window.__installPrompt = null;
      setDeferred(null);
      setMode('installed');
    };
    takeSaved();
    window.addEventListener('installpromptready', takeSaved);
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('installpromptready', takeSaved);
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, [showOnDesktop]);

  if (mode === 'hidden') return null;

  if (mode === 'installed') {
    return <p className={cn('text-center text-sm text-success', className)}>{t('installed')}</p>;
  }

  async function onClick() {
    if (mode === 'prompt' && deferred) {
      await deferred.prompt();
      const { outcome } = await deferred.userChoice;
      // الحدث يُستعمل مرة واحدة؛ رفضه يعيد الزر إلى خطوات المتصفح اليدوية
      window.__installPrompt = null;
      setDeferred(null);
      setMode(outcome === 'accepted' ? 'installed' : detect(showOnDesktop));
      return;
    }
    setOpen((value) => !value);
  }

  const steps: { icon: typeof Download | null; text: string }[] =
    mode === 'ios'
      ? [
          { icon: Share, text: t('iosStep1') },
          { icon: SquarePlus, text: t('iosStep2') },
          { icon: Download, text: t('iosStep3') },
        ]
      : mode === 'desktop-chromium'
        ? [
            { icon: MonitorDown, text: t('chromiumStep1') },
            { icon: null, text: t('chromiumStep2') },
          ]
        : mode === 'desktop-safari'
          ? [
              { icon: null, text: t('safariMacStep1') },
              { icon: null, text: t('safariMacStep2') },
            ]
          : mode === 'desktop-unsupported'
            ? []
            : [
                { icon: null, text: t('androidStep1') },
                { icon: Download, text: t('androidStep2') },
              ];
  const title =
    mode === 'ios'
      ? t('iosTitle')
      : mode.startsWith('desktop-')
        ? t('desktopTitle')
        : t('androidTitle');

  return (
    <div className={cn('rounded-xl border border-primary/30 bg-primary-soft/40 p-4', className)}>
      <button
        type="button"
        onClick={onClick}
        aria-expanded={mode === 'prompt' ? undefined : open}
        className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-primary/40 bg-surface px-4 text-sm font-medium text-primary hover:bg-primary-soft"
      >
        <Download className="size-4" aria-hidden="true" />
        {t('button')}
      </button>
      <p className="mt-2 text-center text-xs text-muted">{t('hint')}</p>

      {open && mode !== 'prompt' ? (
        <div className="mt-4 rounded-lg border border-border bg-surface p-4 text-start">
          <div className="mb-3 flex items-center justify-between gap-2">
            <p className="text-sm font-semibold">{title}</p>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label={t('close')}
              className="-m-1.5 grid size-11 shrink-0 place-items-center rounded-md text-muted hover:bg-surface-hover"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>
          {mode === 'ios' ? <p className="mb-3 text-xs text-muted">{t('iosSafari')}</p> : null}
          {mode === 'desktop-unsupported' ? (
            <p className="text-sm leading-relaxed">{t('desktopUnsupported')}</p>
          ) : null}
          {steps.length ? (
            <ol className="space-y-3">
              {steps.map(({ icon: Icon, text }, index) => (
                <li key={text} className="flex items-start gap-3 text-sm">
                  <span className="num grid size-6 shrink-0 place-items-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">
                    {index + 1}
                  </span>
                  <span className="flex-1 leading-relaxed">{text}</span>
                  {Icon ? (
                    <Icon className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
                  ) : null}
                </li>
              ))}
            </ol>
          ) : null}
          {mode === 'desktop-chromium' ? (
            <p className="mt-3 text-xs text-muted">{t('chromiumInstalled')}</p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
