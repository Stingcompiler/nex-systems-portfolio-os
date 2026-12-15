import type { ReactNode } from 'react';

import { Link } from '@/lib/i18n/navigation';
import { toParagraphs } from '@/lib/utils/format';
import { cn } from '@/lib/utils/cn';

/**
 * [بند 14] كل درجة خلفية من رمز soft صريح — لا تخفيف بالشفافية.
 * [بند 4] أُضيفت النبرات الدلالية التي كانت اللوحة تكتبها يدويًا.
 */
type Tone = 'default' | 'primary' | 'accent' | 'success' | 'warning' | 'danger';

const TONES: Record<Tone, string> = {
  default: 'bg-surface-hover text-muted',
  primary: 'bg-primary-soft text-primary',
  accent: 'bg-accent-soft text-accent',
  success: 'bg-success-soft text-success',
  warning: 'bg-warning-soft text-warning',
  danger: 'bg-danger-soft text-danger',
};

export function Badge({
  children,
  tone = 'default',
  className,
}: {
  children: ReactNode;
  tone?: Tone;
  className?: string;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium',
        TONES[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

/**
 * شريحة زجاجية فوق غلاف صورة (القطاع في بطاقات المشاريع والمنتجات).
 * النص foreground دائمًا: التركوازي والخافت لا يبلغان 4.5:1 فوق صورة داكنة
 * إلا بعتامة شبه كاملة. على الهاتف واللمس تصير صلبة بلا تغبيش (globals.css).
 * تجلس على الحد بين الغلاف ونص البطاقة لا في زاوية الصورة: الأغلفة تضع شعارها
 * وواجهتها في الزوايا العليا فكانت الشريحة تغطيها (فحص الإنتاج 2026-12-15).
 * يضعها الأب داخل حاوية relative تلفّ الصورة وحدها.
 */
export function CoverChip({ children }: { children: ReactNode }) {
  return (
    <span className="glass-chip pointer-events-none absolute bottom-0 start-5 z-10 translate-y-1/2 inline-flex items-center rounded-full border border-white/50 px-2.5 py-1 text-xs font-medium text-foreground shadow-subtle dark:border-white/10">
      {children}
    </span>
  );
}

export function Card({
  children,
  className,
  interactive = false,
}: {
  children: ReactNode;
  className?: string;
  interactive?: boolean;
}) {
  return (
    <div
      className={cn(
        'rounded-xl border border-border bg-surface p-6 shadow-subtle',
        interactive &&
          'group/card transition-all duration-normal hover:-translate-y-1 ' +
            'hover:border-primary/30 hover:shadow-elevated focus-within:shadow-elevated',
        className,
      )}
    >
      {children}
    </div>
  );
}

/** نص من قاعدة البيانات يُعرض كفقرات — بلا dangerouslySetInnerHTML. */
export function Prose({ text, className }: { text: string | null | undefined; className?: string }) {
  const paragraphs = toParagraphs(text);
  if (!paragraphs.length) return null;

  return (
    <div className={cn('prose-content', className)}>
      {paragraphs.map((paragraph, index) => (
        <p key={index}>{paragraph}</p>
      ))}
    </div>
  );
}

/** [بند 8] aria-label من الترجمة لا مكتوبًا في الشيفرة. */
export function Breadcrumbs({
  items,
  label,
}: {
  items: { name: string; href?: string }[];
  label: string;
}) {
  return (
    <nav aria-label={label} className="mb-6">
      <ol className="flex flex-wrap items-center gap-2 text-sm text-muted">
        {items.map((item, index) => (
          <li key={item.name} className="flex items-center gap-2">
            {item.href ? (
              // مساحة لمس 44×44 دون تغيير التخطيط: الهامش السالب يعيد السطر لارتفاعه
              <Link
                href={item.href}
                className="-my-3 inline-flex min-h-11 min-w-11 items-center justify-center hover:text-foreground"
              >
                {item.name}
              </Link>
            ) : (
              <span aria-current="page" className="text-foreground">
                {item.name}
              </span>
            )}
            {index < items.length - 1 ? (
              <span aria-hidden="true" className="text-border">
                /
              </span>
            ) : null}
          </li>
        ))}
      </ol>
    </nav>
  );
}

/** يحقن بيانات منظّمة بأمان — JSON فقط. */
export function JsonLd({ data }: { data: Record<string, unknown> | null }) {
  if (!data) return null;
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, '\\u003c') }}
    />
  );
}
