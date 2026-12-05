'use client';

import { useState, type ReactNode } from 'react';

import { cn } from '@/lib/utils/cn';

/**
 * مرشح القطاعات في قسم المنتجات على الرئيسية: البطاقات تُرسم في الخادم
 * وتصل جاهزة، وهذا المكوّن يخفي ويُظهر فقط — لا طلب جديد ولا تنقّل.
 */
export function ProductFilter({
  sectors,
  cards,
  allLabel,
  label,
}: {
  sectors: { value: string; label: string }[];
  cards: { key: number; sector: string; node: ReactNode }[];
  allLabel: string;
  label: string;
}) {
  const [active, setActive] = useState<string | null>(null);
  const visible = active ? cards.filter((card) => card.sector === active) : cards;
  const options = [{ value: null as string | null, label: allLabel }, ...sectors];

  return (
    <>
      {sectors.length > 1 ? (
        <div role="group" aria-label={label} className="mb-8 flex flex-wrap gap-2">
          {options.map((option) => {
            const on = option.value === active;
            return (
              <button
                key={option.value ?? 'all'}
                type="button"
                aria-pressed={on}
                onClick={() => setActive(option.value)}
                className={cn(
                  'inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-medium transition-colors duration-fast',
                  on
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-border text-muted hover:border-border-strong hover:text-foreground',
                )}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      ) : null}
      <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {visible.map((card) => (
          <li key={card.key}>{card.node}</li>
        ))}
      </ul>
    </>
  );
}
