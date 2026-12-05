'use client';

import { useId, useRef, useState, type KeyboardEvent } from 'react';

import { CoverImage } from '@/components/content/media';
import type { ProjectImage } from '@/lib/api/types';
import { cn } from '@/lib/utils/cn';

/**
 * جولة في شاشات المنتج: كل لقطة من معرض المشروع تبويب باسم تعليقها.
 * تبويبات ARIA بأسهم لوحة المفاتيح؛ اللقطة الحالية وحدها في الصفحة.
 */
export function ScreenTour({
  images,
  label,
  fallbackTitle,
}: {
  images: ProjectImage[];
  label: string;
  fallbackTitle: string;
}) {
  const [active, setActive] = useState(0);
  const baseId = useId();
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const current = images[active];

  function onKeyDown(event: KeyboardEvent) {
    const rtl = document.documentElement.dir === 'rtl';
    const step: Record<string, number> = {
      ArrowRight: rtl ? -1 : 1,
      ArrowLeft: rtl ? 1 : -1,
    };
    let next: number | null = null;
    if (event.key in step) next = (active + step[event.key] + images.length) % images.length;
    if (event.key === 'Home') next = 0;
    if (event.key === 'End') next = images.length - 1;
    if (next === null) return;
    event.preventDefault();
    setActive(next);
    tabs.current[next]?.focus();
  }

  const title = (index: number) => images[index].caption || `${fallbackTitle} ${index + 1}`;

  return (
    <div>
      {images.length > 1 ? (
        <div
          role="tablist"
          aria-label={label}
          onKeyDown={onKeyDown}
          className="mb-6 flex flex-wrap gap-2"
        >
          {images.map((image, index) => (
            <button
              key={image.id}
              ref={(node) => {
                tabs.current[index] = node;
              }}
              id={`${baseId}-tab-${index}`}
              type="button"
              role="tab"
              aria-selected={index === active}
              aria-controls={`${baseId}-panel`}
              tabIndex={index === active ? 0 : -1}
              onClick={() => setActive(index)}
              className={cn(
                'inline-flex min-h-11 max-w-xs items-center truncate rounded-full border px-4 text-sm font-medium transition-colors duration-fast',
                index === active
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-border text-muted hover:border-border-strong hover:text-foreground',
              )}
            >
              <span className="truncate">{title(index)}</span>
            </button>
          ))}
        </div>
      ) : null}

      <figure
        id={`${baseId}-panel`}
        role={images.length > 1 ? 'tabpanel' : undefined}
        aria-labelledby={images.length > 1 ? `${baseId}-tab-${active}` : undefined}
      >
        <CoverImage
          key={current.id}
          media={current.image}
          alt={current.caption || fallbackTitle}
          natural
          quality={90}
          sizes="(max-width: 1280px) 100vw, 1200px"
          className="rounded-xl border border-border shadow-card"
        />
        {current.caption && images.length === 1 ? (
          <figcaption className="mt-2 text-sm text-muted">{current.caption}</figcaption>
        ) : null}
      </figure>
    </div>
  );
}
