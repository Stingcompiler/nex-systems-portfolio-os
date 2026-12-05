'use client';

import { ChevronLeft } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { IconButton } from '@/components/ui/button';
import { cn } from '@/lib/utils/cn';

/**
 * أزرار السابق/التالي وملخص «صفحة 2 من 5 — 93 عنصرًا». مشتركة بين محرك
 * الموارد وصفحات إدارة العملاء المكتوبة يدويًا. تختفي حين تكفي صفحة واحدة.
 */
export function Pagination({
  page,
  totalPages,
  count,
  onPageChange,
  className,
}: {
  page: number;
  totalPages: number;
  count: number;
  onPageChange: (page: number) => void;
  className?: string;
}) {
  const t = useTranslations('dashboard');
  if (totalPages <= 1) return null;

  return (
    <nav
      aria-label={t('pagination.label')}
      className={cn('mt-4 flex items-center justify-between gap-3 text-sm', className)}
    >
      <p className="text-muted">
        {t.rich('pagination.summary', {
          page,
          total: totalPages,
          count,
          ltr: (chunks) => <span className="num inline">{chunks}</span>,
        })}
      </p>
      <div className="flex gap-1">
        {/* أيقونة واحدة ثابتة تنعكس بالـCSS — لا تفريع على اللغة */}
        <IconButton
          label={t('pagination.prev')}
          disabled={page <= 1}
          onClick={() => onPageChange(Math.max(1, page - 1))}
          className="border border-border"
        >
          <ChevronLeft className="size-4 flip-rtl" aria-hidden="true" />
        </IconButton>
        <IconButton
          label={t('pagination.next')}
          disabled={page >= totalPages}
          onClick={() => onPageChange(Math.min(totalPages, page + 1))}
          className="border border-border"
        >
          <ChevronLeft className="size-4 rotate-180 flip-rtl" aria-hidden="true" />
        </IconButton>
      </div>
    </nav>
  );
}
