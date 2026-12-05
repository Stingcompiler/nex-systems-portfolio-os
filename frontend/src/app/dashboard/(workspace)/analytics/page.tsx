'use client';

import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { ExternalLink, RotateCw } from 'lucide-react';
import { useState, type ReactNode } from 'react';

import { CountUp } from '@/components/ui/count-up';
import { IndicatorTrack } from '@/components/ui/indicator-track';
import { REQUEST_STATUSES } from '@/features/dashboard/crm/shared';
import { ListSkeleton } from '@/features/dashboard/list-skeleton';
import { api } from '@/lib/api/client';
import { cn } from '@/lib/utils/cn';

interface Counts {
  page_views: number;
  unique_visitors: number;
  leads: number;
  requests: number;
}

interface Overview extends Counts {
  range_days: number;
  previous?: Counts;
  members: number;
  published_posts: number;
}

interface Funnel {
  range_days: number;
  requests: number;
  leads: number;
  clients: number;
}

type TrafficDay = { date: string; views: number; visitors: number };

interface ProductStats {
  range_days: number;
  results: {
    slug: string;
    title: string;
    is_published: boolean;
    views: number;
    visitors: number;
    demo_requests: number;
  }[];
}

// أرقام لاتينية كبقية اللوحة — كانت «٣٠ يومًا» وحدها بالأرقام الهندية
const RANGES = [
  { value: '7d', label: '7 أيام' },
  { value: '30d', label: '30 يومًا' },
  { value: '90d', label: '90 يومًا' },
];

function useAnalytics<T>(endpoint: string, range?: string) {
  return useQuery({
    queryKey: ['analytics', endpoint, range ?? 'all'],
    queryFn: async () => {
      const { data } = await api.get<T>(`/analytics/${endpoint}/`, {
        params: range ? { range } : {},
      });
      return data;
    },
    // تبقى أرقام المدة السابقة حتى تصل الجديدة: العدّاد يتحرك من القيمة
    // القديمة إليها بدل «—» ثم العدّ من الصفر
    placeholderData: (previous) => previous,
  });
}

export default function AnalyticsPage() {
  const [range, setRange] = useState('30d');

  const overview = useAnalytics<Overview>('overview', range);
  const traffic = useAnalytics<TrafficDay[]>('traffic', range);
  const sources = useAnalytics<{ source: string; views: number }[]>('sources', range);
  const devices = useAnalytics<{ device_type: string; views: number }[]>('devices', range);
  const top = useAnalytics<{ content_type: string; object_slug: string; views: number }[]>(
    'top-content',
    range,
  );
  const funnel = useAnalytics<Funnel>('funnel', range);
  const products = useAnalytics<ProductStats>('products', range);
  const byStatus = useAnalytics<{ status: string; count: number }[]>('requests-by-status');

  const o = overview.data;
  const p = o?.previous;

  return (
    <div>
      <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-h2 font-semibold">التحليلات</h1>
          <p className="mt-1 text-sm text-muted">
            إحصائيات داخلية تحترم الخصوصية — بلا تتبّع أو كوكيز.
          </p>
        </div>
        <IndicatorTrack
          className="inline-flex rounded border border-border p-0.5"
          indicatorClassName="rounded bg-primary"
        >
          {RANGES.map((option) => (
            <button
              key={option.value}
              type="button"
              onClick={() => setRange(option.value)}
              aria-pressed={range === option.value}
              data-active={range === option.value}
              className={cn(
                'num relative z-10 min-h-9 rounded px-3 text-sm transition-colors',
                range === option.value ? 'text-primary-foreground' : 'text-muted',
              )}
            >
              {option.label}
            </button>
          ))}
        </IndicatorTrack>
      </header>

      {overview.isError && !o ? (
        <div className="mb-8">
          <ErrorState onRetry={() => overview.refetch()} />
        </div>
      ) : (
        // مؤشرات في شريط واحد بخط فاصل (docs/ui-profile.md) لا بطاقة وأيقونة لكل رقم
        <div className="mb-8 grid gap-px overflow-hidden rounded-xl border border-border bg-border sm:grid-cols-2 lg:grid-cols-4">
          <Tile label="المشاهدات" value={o?.page_views} previous={p?.page_views} />
          <Tile label="زوّار فريدون" value={o?.unique_visitors} previous={p?.unique_visitors} />
          <Tile label="طلبات المشاريع" value={o?.requests} previous={p?.requests} />
          <Tile label="عملاء محتملون" value={o?.leads} previous={p?.leads} />
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="الزيارات اليومية" query={traffic} className="lg:col-span-2">
          {(data) => <TrafficChart data={data} />}
        </Panel>

        <Panel title="المنتجات: الزيارات وطلبات العرض" query={products} className="lg:col-span-2">
          {(data) => <ProductsTable data={data} />}
        </Panel>

        <Panel title="مسار الطلبات في المدة" query={funnel}>
          {(data) => <FunnelChart data={data} />}
        </Panel>

        <Panel title="الطلبات حسب الحالة — كل الوقت" query={byStatus}>
          {(data) => (
            <BarList
              rows={data.map((row) => ({
                label: REQUEST_STATUSES.find((s) => s.value === row.status)?.label ?? row.status,
                value: row.count,
              }))}
              empty="لا طلبات بعد"
            />
          )}
        </Panel>

        <Panel title="مصادر الزيارات" query={sources}>
          {(data) => (
            <BarList
              rows={data.map((r) => ({ label: r.source, value: r.views }))}
              empty="لا مصادر بعد"
            />
          )}
        </Panel>

        <Panel title="الأجهزة" query={devices}>
          {(data) => (
            <BarList
              rows={data.map((r) => ({
                label: DEVICE_LABELS[r.device_type] ?? r.device_type,
                value: r.views,
              }))}
              empty="لا بيانات بعد"
            />
          )}
        </Panel>

        <Panel title="المحتوى الأكثر مشاهدة" query={top} className="lg:col-span-2">
          {(data) => (
            <BarList
              rows={data.map((r) => ({
                label: `${TYPE_LABELS[r.content_type] ?? r.content_type} — ${r.object_slug}`,
                value: r.views,
                // الصفحة العامة نفسها: تُفتح في لسان جديد لتبقى التحليلات مفتوحة
                href: `/ar/${r.content_type}/${r.object_slug}`,
              }))}
              empty="لا مشاهدات بعد"
            />
          )}
        </Panel>
      </div>
    </div>
  );
}

/**
 * أيّ منتج يجذب الزوار وأيّها يتحوّل إلى طلب عرض. النسبة تُحسب على الزوار
 * الفريدين، وتُترك فارغة حين لا زوار: «0%» من لا أحد توحي بفشل لم يحدث.
 */
function ProductsTable({ data }: { data: ProductStats }) {
  if (!data.results.length) {
    return <p className="text-sm text-muted">لا منتجات بعد.</p>;
  }
  return (
    <div className="-mx-5 overflow-x-auto">
      <table className="w-full min-w-[32rem] text-sm">
        <thead>
          <tr className="border-b border-border text-xs text-muted">
            <th className="px-5 py-2 text-start font-medium">المنتج</th>
            <th className="px-3 py-2 text-start font-medium">زوار الصفحة</th>
            <th className="px-3 py-2 text-start font-medium">المشاهدات</th>
            <th className="px-3 py-2 text-start font-medium">طلبات العرض</th>
            <th className="px-5 py-2 text-start font-medium">التحويل</th>
          </tr>
        </thead>
        <tbody>
          {data.results.map((row) => (
            <tr key={row.slug} className="border-b border-border last:border-0">
              <td className="px-5 py-2.5">
                <a
                  href={`/ar/products/${row.slug}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-medium hover:text-primary hover:underline"
                >
                  {row.title}
                  <ExternalLink className="size-3.5 text-muted" aria-hidden="true" />
                </a>
                {!row.is_published ? (
                  <span className="ms-2 text-xs text-muted">(غير منشور)</span>
                ) : null}
              </td>
              <td className="num px-3 py-2.5">{numberFmt.format(row.visitors)}</td>
              <td className="num px-3 py-2.5 text-muted">{numberFmt.format(row.views)}</td>
              <td
                className={cn(
                  'num px-3 py-2.5',
                  row.demo_requests ? 'font-semibold text-primary' : 'text-muted',
                )}
              >
                {row.demo_requests}
              </td>
              <td className="num px-5 py-2.5 text-muted">
                {row.visitors ? `${Math.round((row.demo_requests * 100) / row.visitors)}%` : '—'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const DEVICE_LABELS: Record<string, string> = {
  mobile: 'هاتف',
  tablet: 'لوحي',
  desktop: 'سطح مكتب',
};
const TYPE_LABELS: Record<string, string> = {
  blog: 'مقال',
  projects: 'مشروع',
  products: 'منتج',
  services: 'خدمة',
  solutions: 'حل',
  'case-studies': 'دراسة',
};

const numberFmt = new Intl.NumberFormat('en-US');
const dayFmt = new Intl.DateTimeFormat('ar', {
  day: 'numeric',
  month: 'short',
  numberingSystem: 'latn',
});

/** التغيّر عن الفترة السابقة بالطول نفسه — بلا قيمة سابقة لا نسبة تُخترع. */
function Delta({ value, previous }: { value: number; previous: number }) {
  if (previous === 0) {
    return value > 0 ? (
      <p className="mt-1 text-xs text-muted">لا بيانات في الفترة السابقة</p>
    ) : null;
  }
  const change = Math.round(((value - previous) / previous) * 100);
  const tone = change > 0 ? 'text-success' : change < 0 ? 'text-danger' : 'text-muted';
  return (
    <p className="mt-1 text-xs text-muted">
      <span className={cn('num font-medium', tone)} dir="ltr">
        {change > 0 ? '+' : ''}
        {change}%
      </span>{' '}
      عن الفترة السابقة (<span className="num">{numberFmt.format(previous)}</span>)
    </p>
  );
}

function Tile({ label, value, previous }: { label: string; value?: number; previous?: number }) {
  return (
    <div className="bg-surface p-5">
      <p className="text-sm text-muted">{label}</p>
      <p className="mt-1 text-h2 font-bold" dir="ltr">
        {value === undefined ? '—' : <CountUp value={value} />}
      </p>
      {value !== undefined && previous !== undefined ? (
        <Delta value={value} previous={previous} />
      ) : null}
    </div>
  );
}

function ErrorState({ onRetry }: { onRetry: () => void }) {
  return (
    <div
      role="alert"
      className="flex flex-col items-center gap-3 rounded-lg border border-danger/30 bg-danger/5 py-6 text-center text-sm"
    >
      <p>تعذّر تحميل هذه البيانات.</p>
      <button
        type="button"
        onClick={onRetry}
        className="inline-flex min-h-11 items-center gap-2 rounded border border-border bg-surface px-4 text-sm hover:bg-surface-hover"
      >
        <RotateCw className="size-4" aria-hidden="true" />
        إعادة المحاولة
      </button>
    </div>
  );
}

/** لوحة تعرض حالات الاستعلام الثلاث: تحميل، خطأ بزر إعادة، بيانات. */
function Panel<T>({
  title,
  query,
  className,
  children,
}: {
  title: string;
  query: UseQueryResult<T>;
  className?: string;
  children: (data: T) => ReactNode;
}) {
  return (
    <section
      className={cn('rounded-lg border border-border bg-surface p-5', className)}
      aria-busy={query.isFetching || undefined}
    >
      <h2 className="mb-4 text-sm font-semibold">{title}</h2>
      {query.data !== undefined ? (
        children(query.data)
      ) : query.isError ? (
        <ErrorState onRetry={() => query.refetch()} />
      ) : (
        <ListSkeleton rows={3} />
      )}
    </section>
  );
}

function BarList({
  rows,
  empty,
}: {
  rows: { label: string; value: number; href?: string }[];
  empty: string;
}) {
  if (!rows.length) return <p className="py-6 text-center text-sm text-muted">{empty}</p>;
  const max = Math.max(...rows.map((r) => r.value), 1);
  return (
    <ul className="space-y-2.5">
      {rows.map((row, index) => (
        <li key={index}>
          <div className="mb-1 flex items-center justify-between gap-2 text-sm">
            {row.href ? (
              <a
                href={row.href}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-w-0 items-center gap-1.5 hover:text-primary hover:underline"
                title={row.label}
              >
                <span className="line-clamp-1">{row.label}</span>
                <ExternalLink className="size-3.5 shrink-0 text-muted" aria-hidden="true" />
                <span className="sr-only">(يفتح في لسان جديد)</span>
              </a>
            ) : (
              <span className="line-clamp-1" title={row.label}>
                {row.label}
              </span>
            )}
            <span className="num shrink-0 text-muted" dir="ltr">
              {numberFmt.format(row.value)}
            </span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-surface-hover">
            <div
              className="h-full rounded-full bg-primary transition-[width] duration-slow ease-out motion-safe:animate-fill ltr:origin-left rtl:origin-right"
              style={{ width: `${(row.value / max) * 100}%`, animationDelay: `${index * 60}ms` }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}

/**
 * طلب ← عميل محتمل ← عميل لمجموعة واحدة من الطلبات (المُرسلة في المدة).
 * النسبة من أول مرحلة، والعدد مكتوب بجانب كل شريط — لا لون وحده.
 */
function FunnelChart({ data }: { data: Funnel }) {
  if (!data.requests) {
    return <p className="py-6 text-center text-sm text-muted">لا طلبات في هذه المدة.</p>;
  }
  const stages = [
    { label: 'طلبات مُرسلة', value: data.requests },
    { label: 'صارت عملاء محتملين', value: data.leads },
    { label: 'تحوّلت إلى عملاء', value: data.clients },
  ];
  return (
    <ol className="space-y-3">
      {stages.map((stage, index) => {
        const share = Math.round((stage.value / data.requests) * 100);
        return (
          <li key={stage.label}>
            <div className="mb-1 flex items-center justify-between gap-2 text-sm">
              <span>{stage.label}</span>
              <span className="num shrink-0 text-muted" dir="ltr">
                {numberFmt.format(stage.value)}
                {index > 0 ? ` · ${share}%` : ''}
              </span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-surface-hover">
              <div
                className="h-full rounded-full bg-primary ltr:origin-left rtl:origin-right motion-safe:animate-fill"
                style={{ width: `${Math.max(share, stage.value ? 2 : 0)}%` }}
              />
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/**
 * أعمدة المشاهدات اليومية — سلسلة واحدة بلون واحد فلا مفتاح ألوان؛ العنوان
 * يسمّيها. محور رأسي بقيمتين (0 والأعلى) ومحور أفقي بأول وآخر تاريخ ووسطه،
 * وتلميح لكل عمود عند المرور أو التركيز، وجدول مخفي لقارئ الشاشة.
 */
function TrafficChart({ data }: { data: TrafficDay[] }) {
  const [active, setActive] = useState<number | null>(null);
  if (!data.length) {
    return <p className="py-6 text-center text-sm text-muted">لا زيارات بعد.</p>;
  }
  const max = Math.max(...data.map((d) => d.views), 1);
  const ticks = Array.from(new Set([0, Math.floor((data.length - 1) / 2), data.length - 1]));
  const current = active === null ? null : data[active];
  const label = (iso: string) => dayFmt.format(new Date(`${iso}T00:00:00`));

  return (
    <figure>
      <div className="flex gap-2">
        {/* المحور الرأسي: الأعلى والصفر فقط — الشبكة خافتة */}
        <div className="num flex h-44 flex-col justify-between text-xs text-muted" dir="ltr">
          <span>{numberFmt.format(max)}</span>
          <span>0</span>
        </div>
        <div className="relative flex-1">
          <div
            className="pointer-events-none absolute inset-x-0 top-0 border-t border-dashed border-border"
            aria-hidden="true"
          />
          <div
            className="flex h-44 items-end gap-0.5 border-b border-border"
            aria-hidden="true"
            onMouseLeave={() => setActive(null)}
          >
            {data.map((day, index) => (
              <button
                key={day.date}
                type="button"
                tabIndex={-1}
                onMouseEnter={() => setActive(index)}
                onFocus={() => setActive(index)}
                className="group flex h-full flex-1 items-end"
              >
                <span
                  className={cn(
                    'block w-full origin-bottom rounded-t-[4px] transition-[height,background-color] duration-slow ease-out motion-safe:animate-grow',
                    active === index ? 'bg-primary' : 'bg-primary/70',
                  )}
                  style={{
                    height: `${Math.max((day.views / max) * 100, day.views ? 2 : 0)}%`,
                    animationDelay: `${Math.min(index * 20, 400)}ms`,
                  }}
                />
              </button>
            ))}
          </div>
          {current ? (
            <div
              className="pointer-events-none absolute -top-2 z-10 -translate-y-full rounded border border-border bg-surface px-2.5 py-1.5 text-xs shadow-card"
              style={{ insetInlineStart: `${((active ?? 0) / data.length) * 100}%` }}
            >
              <p className="font-medium">{label(current.date)}</p>
              <p className="num text-muted">
                {numberFmt.format(current.views)} مشاهدة · {numberFmt.format(current.visitors)} زائر
              </p>
            </div>
          ) : null}
          {/* المحور الأفقي: أول المدة ووسطها وآخرها */}
          <div className="num mt-1 flex justify-between text-xs text-muted" aria-hidden="true">
            {ticks.map((index) => (
              <span key={index}>{label(data[index].date)}</span>
            ))}
          </div>
        </div>
      </div>
      <table className="sr-only">
        <caption>المشاهدات والزوار لكل يوم</caption>
        <thead>
          <tr>
            <th scope="col">اليوم</th>
            <th scope="col">المشاهدات</th>
            <th scope="col">الزوار</th>
          </tr>
        </thead>
        <tbody>
          {data.map((day) => (
            <tr key={day.date}>
              <th scope="row">{label(day.date)}</th>
              <td>{day.views}</td>
              <td>{day.visitors}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
