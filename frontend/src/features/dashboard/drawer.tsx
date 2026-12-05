'use client';

import { X } from 'lucide-react';
import { useEffect, useId, useRef, type ReactNode } from 'react';

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * درج جانبي مشترك لتفاصيل العميل المحتمل والطلب والعميل.
 *
 * كانت الأدراج الثلاثة مكتوبة كلٌّ على حدة: لا Escape يغلقها، والتركيز يبقى
 * خلفها في الصفحة، فيتنقّل مستخدم لوحة المفاتيح بين عناصر لا يراها. هنا:
 * role=dialog وaria-modal، التركيز ينتقل إلى الدرج ويُحبس فيه، Escape أو
 * النقر خارجه يغلقه، ويعود التركيز إلى ما فتحه.
 */
export function Drawer({
  title,
  label,
  onClose,
  children,
  footer,
  width = 'max-w-lg',
}: {
  /** عنوان مرئي في رأس الدرج */
  title: ReactNode;
  /** الاسم الذي يُقرأ للدرج (مثل «تفاصيل العميل المحتمل») */
  label: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  width?: string;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  // onClose يتغير مع كل رسم في الصفحات؛ المرجع يمنع إعادة تركيب المستمع
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const panel = panelRef.current;
    // أول عنصر تفاعلي في الدرج (زر الإغلاق في الرأس)، وإلا الدرج نفسه
    const first = panel?.querySelector<HTMLElement>(FOCUSABLE);
    (first ?? panel)?.focus();
    const { overflow } = document.body.style;
    document.body.style.overflow = 'hidden';

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.stopPropagation();
        closeRef.current();
        return;
      }
      if (event.key !== 'Tab' || !panel) return;
      const items = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
        (element) => element.offsetParent !== null,
      );
      if (!items.length) return;
      const firstItem = items[0];
      const lastItem = items[items.length - 1];
      if (event.shiftKey && document.activeElement === firstItem) {
        event.preventDefault();
        lastItem.focus();
      } else if (!event.shiftKey && document.activeElement === lastItem) {
        event.preventDefault();
        firstItem.focus();
      }
    }

    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = overflow;
      // يعود التركيز إلى الزر أو الصف الذي فتح الدرج
      if (opener && document.contains(opener)) opener.focus();
    };
  }, []);

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-background/80 backdrop-blur-sm"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        aria-describedby={titleId}
        tabIndex={-1}
        className={`flex h-dvh w-full ${width} flex-col border-s border-border bg-surface shadow-card focus:outline-none`}
      >
        <div className="flex items-center gap-3 border-b border-border p-4">
          <h2 id={titleId} className="min-w-0 flex-1 truncate text-h3 font-semibold">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="inline-flex size-11 shrink-0 items-center justify-center rounded text-muted hover:bg-surface-hover"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-4">{children}</div>
        {footer ? <div className="border-t border-border p-4">{footer}</div> : null}
      </div>
    </div>
  );
}
