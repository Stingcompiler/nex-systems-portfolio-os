'use client';

import {
  ArrowDown,
  ArrowUp,
  ExternalLink,
  Eye,
  EyeOff,
  LoaderCircle,
  Pencil,
  Plus,
  Search,
  Trash2,
  TriangleAlert,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useId, useMemo, useRef, useState } from 'react';

import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { MediaThumb } from '@/features/dashboard/media/media-picker';
import { Pagination } from '@/features/dashboard/pagination';
import { ResourceForm } from '@/features/dashboard/resource/resource-form';
import { useDebounced } from '@/features/dashboard/use-debounced';
import type { ColumnConfig, ResourceConfig } from '@/features/dashboard/resource/types';
import {
  identifierOf,
  useResourceList,
  useResourceMutations,
  type ResourceRow,
} from '@/features/dashboard/resource/use-resource';
import { Button, IconButton } from '@/components/ui/button';
import { Badge } from '@/components/ui/misc';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { toApiError } from '@/lib/api/client';
import { cn } from '@/lib/utils/cn';

/** مفاتيح الرابط التي تخص صفحات تحمل القائمة (تبويب الصفحة) — تُحفظ كما هي. */
const FOREIGN_PARAMS = ['section', 'tab'];

interface ListState {
  page: number;
  search: string;
  filters: Record<string, string>;
  ordering?: string;
}

/**
 * حالة القائمة من الرابط أولًا ثم من الجلسة: الرابط يُنسخ ويُرسل
 * (`/dashboard/blog/posts?status=in_review`) وتفتحه بطاقات النظرة العامة
 * مفلترًا، والجلسة تحفظ موضع من عاد من صفحة أخرى بلا رابط.
 * `list` يميّز قائمة عن أخرى في الصفحات ذات التبويبات (التصنيفات والوسوم).
 */
function readListState(config: ResourceConfig, stateKey: string): ListState | null {
  if (typeof window === 'undefined') return null;
  const url = new URLSearchParams(window.location.search);
  const owner = url.get('list');
  const filterNames = config.filters?.map((filter) => filter.name) ?? [];
  const ownKeys = ['q', 'page', 'ordering', ...filterNames];
  if ((!owner || owner === config.key) && ownKeys.some((key) => url.has(key))) {
    return {
      page: Math.max(1, Number(url.get('page')) || 1),
      search: url.get('q') ?? '',
      ordering: url.get('ordering') ?? '',
      filters: Object.fromEntries(
        filterNames.filter((name) => url.get(name)).map((name) => [name, url.get(name)!]),
      ),
    };
  }
  try {
    return JSON.parse(sessionStorage.getItem(stateKey) ?? 'null') as ListState | null;
  } catch {
    return null;
  }
}

function Cell({
  column,
  row,
  locale,
  t,
}: {
  column: ColumnConfig;
  row: ResourceRow;
  locale: string;
  t: ReturnType<typeof useTranslations>;
}) {
  const value = row[column.name];

  switch (column.type) {
    case 'issues': {
      const missing = column.issues?.(row) ?? [];
      if (!missing.length) return <Badge tone="success">مكتمل</Badge>;
      return (
        <span title={missing.join('، ')}>
          <Badge tone="warning">
            ينقصه <span className="num ms-1">{missing.length}</span>
          </Badge>
          <span className="sr-only">: {missing.join('، ')}</span>
        </span>
      );
    }

    // [بند 4] نبرات Badge الدلالية بدل bg-success/15 المكتوبة يدويًا
    case 'boolean':
      return <Badge tone={value ? 'success' : 'default'}>{value ? t('yes') : t('no')}</Badge>;

    case 'badge':
      return value ? (
        <Badge tone="primary">{String(value)}</Badge>
      ) : (
        <span className="text-muted">—</span>
      );

    case 'choice':
      return <span>{column.map?.[String(value)] ?? String(value ?? '—')}</span>;

    // [تحسين] شارة ملوّنة حسب الحالة — منشور أخضر، مسودة كهرماني، مرفوض أحمر…
    case 'status': {
      if (value === null || value === undefined || value === '') {
        return <span className="text-muted">—</span>;
      }
      const key = String(value);
      return <Badge tone={column.tones?.[key] ?? 'default'}>{column.map?.[key] ?? key}</Badge>;
    }

    // [بند 6 من دليل RTL] الأرقام والتواريخ معزولة اتجاهيًا
    case 'number':
      // القيمة المفقودة ليست صفرًا (§6)
      return value === null || value === undefined || value === '' ? (
        <span className="text-muted">—</span>
      ) : (
        <span className="num">{String(value)}</span>
      );

    case 'date':
      return value ? (
        <time className="num text-muted" dateTime={String(value)}>
          {new Intl.DateTimeFormat(locale, {
            dateStyle: 'medium',
            numberingSystem: 'latn',
          }).format(new Date(String(value)))}
        </time>
      ) : (
        <span className="text-muted">—</span>
      );

    case 'image':
      return (
        <MediaThumb
          media={value as { url?: string; thumbnail_url?: string } | null}
          className="size-10 border border-border"
        />
      );

    default: {
      const text = value === null || value === undefined || value === '' ? '—' : String(value);
      // [بند 12] truncate بارتفاع سطر عادي — line-clamp-1 مع 1.9 يقصّ التشكيل
      return (
        <span className="truncate-line" title={text}>
          {text}
        </span>
      );
    }
  }
}

/**
 * خلية بصورة مصغّرة وسطر ثانٍ حين يطلبهما العمود: الاسم وحده لا يكفي
 * لتمييز عشرة مشاريع متشابهة العناوين، والصورة تُعرف من النظرة الأولى.
 */
function RichCell(props: Parameters<typeof Cell>[0]) {
  const { column, row } = props;
  if (!column.thumb && !column.sub) return <Cell {...props} />;
  const thumb = column.thumb ? (row[column.thumb] as string | null | undefined) : undefined;
  const sub = column.sub?.(row);
  return (
    <span className="flex min-w-0 items-center gap-3">
      {column.thumb ? (
        <MediaThumb
          media={thumb ? { url: thumb } : null}
          className="h-10 w-14 shrink-0 border border-border"
        />
      ) : null}
      <span className="min-w-0">
        <span className="block">
          <Cell {...props} />
        </span>
        {sub ? (
          <span className="truncate-line block text-xs font-normal text-muted">{sub}</span>
        ) : null}
      </span>
    </span>
  );
}

export function ResourcePage({ config }: { config: ResourceConfig }) {
  const { can } = useAuth();
  const toast = useToast();
  // [بند 8] كل نص من مساحة الترجمة dashboard — لا سلسلة عربية في الشيفرة
  const t = useTranslations('dashboard');
  const locale = useLocale();

  // §7: الرجوع إلى القائمة يحفظ البحث والفلاتر والصفحة — محفوظة لهذه الجلسة
  // في المتصفح لكل مورد، فالعودة من صفحة أخرى لا تعيد المستخدم إلى البداية
  const stateKey = `resource-list:${config.key}`;
  const saved = useMemo(() => readListState(config, stateKey), [config, stateKey]);
  const [page, setPage] = useState(saved?.page ?? 1);
  const [searchInput, setSearchInput] = useState(saved?.search ?? '');
  const [filters, setFilters] = useState<Record<string, string>>(saved?.filters ?? {});
  // §7: فرز بثلاث حالات — تصاعدي ← تنازلي ← ترتيب الخادم الافتراضي
  const [ordering, setOrdering] = useState(saved?.ordering ?? '');
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<ResourceRow | null>(null);

  const search = useDebounced(searchInput);
  const params = useMemo(
    () => ({
      page,
      page_size: 25,
      ...(search ? { search } : {}),
      ...(ordering ? { ordering } : {}),
      ...Object.fromEntries(Object.entries(filters).filter(([, value]) => value)),
    }),
    [page, search, filters, ordering],
  );

  const { data, isLoading, isError, error, refetch, isFetching } = useResourceList(config, params);
  const { remove, publish } = useResourceMutations(config);

  const editable = !config.permission || can(config.permission);
  const canCreate = editable && config.canCreate !== false;
  const rows = data?.results ?? [];
  const totalPages = data?.total_pages ?? 1;

  // §7: تحديد متعدد بمربعات وثالث حالة للرأس، وشريط إجراءات جماعية يظهر
  // عند التحديد ويعطّل إجراءات الصف. التحديد يخص الصفحة المعروضة فقط
  const canDeleteRows = editable && config.canDelete !== false;
  const selectable = canDeleteRows || Boolean(config.publishAction && editable);
  const [selected, setSelected] = useState<Set<string | number>>(new Set());
  const [confirmBulk, setConfirmBulk] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);
  const selectedRows = rows.filter((row) => selected.has(identifierOf(config, row)));
  const allSelected = rows.length > 0 && selectedRows.length === rows.length;
  const headerCheckbox = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (headerCheckbox.current) {
      headerCheckbox.current.indeterminate = selectedRows.length > 0 && !allSelected;
    }
  }, [selectedRows.length, allSelected]);
  useEffect(() => {
    setSelected(new Set());
  }, [page, search, filters, ordering]);

  function toggleRow(id: string | number) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAll() {
    setSelected(allSelected ? new Set() : new Set(rows.map((row) => identifierOf(config, row))));
  }

  /** ينفّذ الإجراء على كل المحدَّد ويُبلغ بالنتيجة: الفشل الجزئي لا يُخفى. */
  async function runBulk(action: (row: ResourceRow) => Promise<unknown>, done: string) {
    setBulkBusy(true);
    const results = await Promise.allSettled(selectedRows.map(action));
    setBulkBusy(false);
    setConfirmBulk(false);
    const failed = results.filter((result) => result.status === 'rejected').length;
    const ok = results.length - failed;
    if (ok) toast.success(`${done}: ${ok}`);
    if (failed) toast.error(`تعذّر تنفيذ ${failed} من ${results.length}`);
    setSelected(new Set());
  }
  const searchId = useId();

  // البحث أو الفلتر الجديد يبدأ من الصفحة الأولى — لا عند الاستعادة الأولى
  const restored = useRef(true);
  useEffect(() => {
    if (restored.current) {
      restored.current = false;
      return;
    }
    setPage(1);
  }, [search, filters, ordering]);

  useEffect(() => {
    try {
      sessionStorage.setItem(
        stateKey,
        JSON.stringify({ page, search: searchInput, filters, ordering }),
      );
    } catch {}
  }, [stateKey, page, searchInput, filters, ordering]);

  // ?edit=<المعرّف> يفتح نموذج العنصر مباشرة (روابط «آخر ما عملت عليه» في النظرة
  // العامة). بعد التركيب لا أثناءه: النموذج حوار لا يُرسم في الخادم
  const mountPath = useRef<string | null>(null);
  useEffect(() => {
    mountPath.current = window.location.pathname;
    const url = new URLSearchParams(window.location.search);
    const target = url.get('edit');
    const owner = url.get('list');
    if (target && (!owner || owner === config.key)) {
      setEditingId(config.identifier === 'slug' ? target : Number(target) || target);
      setFormOpen(true);
    }
  }, [config.key, config.identifier]);

  // الحالة تُكتب في الرابط بلا تنقّل (replaceState): يبقى الرابط صالحًا للنسخ
  // والرجوع دون إعادة جلب الصفحة
  useEffect(() => {
    if (!mountPath.current || window.location.pathname !== mountPath.current) return;
    const current = new URLSearchParams(window.location.search);
    const next = new URLSearchParams();
    for (const key of FOREIGN_PARAMS) {
      const value = current.get(key);
      if (value) next.set(key, value);
    }
    if (search) next.set('q', search);
    if (page > 1) next.set('page', String(page));
    if (ordering) next.set('ordering', ordering);
    for (const [name, value] of Object.entries(filters)) if (value) next.set(name, value);
    if (formOpen && editingId !== null) next.set('edit', String(editingId));
    const own = [...next.keys()].some((key) => !FOREIGN_PARAMS.includes(key));
    if (own) next.set('list', config.key);
    const query = next.toString();
    const target = `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`;
    if (target !== `${window.location.pathname}${window.location.search}${window.location.hash}`) {
      window.history.replaceState(null, '', target);
    }
  }, [config.key, search, page, ordering, filters, formOpen, editingId]);

  function toggleSort(name: string) {
    setOrdering((current) => (current === name ? `-${name}` : current === `-${name}` ? '' : name));
  }

  function openCreate() {
    setEditingId(null);
    setFormOpen(true);
  }

  async function onDelete(row: ResourceRow) {
    try {
      await remove.mutateAsync(identifierOf(config, row));
      toast.success(t('toast.deleted'));
      setConfirmDelete(null);
    } catch (caught) {
      toast.error(toApiError(caught).detail);
    }
  }

  async function onTogglePublish(row: ResourceRow) {
    const identifier = identifierOf(config, row);
    try {
      await publish.mutateAsync({ id: identifier, next: !row.is_published });
      toast.success(row.is_published ? t('toast.unpublished') : t('toast.published'));
    } catch (caught) {
      const payload = toApiError(caught);
      const blockers = payload.errors?.is_published;
      toast.error(blockers?.length ? blockers[0] : payload.detail);
    }
  }

  return (
    <div>
      <header className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-h2 font-semibold">{config.title}</h1>
          {config.description ? (
            <p className="mt-1 text-sm text-muted">{config.description}</p>
          ) : null}
        </div>

        {/* [بند 11] زر النظام نفسه بدل bg-primary px-4 rounded اليدوي */}
        {canCreate ? (
          <Button onClick={openCreate}>
            <Plus className="size-4" aria-hidden="true" />
            {t('actions.create')}
          </Button>
        ) : null}
      </header>

      {config.searchable !== false || config.filters?.length ? (
        <div className="mb-4 flex flex-wrap items-end gap-2">
          {config.searchable !== false ? (
            <div className="min-w-56 flex-1">
              {/* الوصولية: تسمية مرتبطة، لا placeholder كبديل */}
              <label htmlFor={searchId} className="mb-1 block text-xs font-medium text-muted">
                {t('search.label', { resource: config.title })}
              </label>
              <div className="relative">
                <Search
                  className="pointer-events-none absolute inset-y-0 start-3 my-auto size-4 text-muted"
                  aria-hidden="true"
                />
                <input
                  id={searchId}
                  type="search"
                  value={searchInput}
                  onChange={(event) => setSearchInput(event.target.value)}
                  placeholder={t('search.placeholder')}
                  className="min-h-11 w-full rounded-lg border border-border-strong bg-background ps-9 pe-3 text-sm"
                />
              </div>
            </div>
          ) : null}

          {config.filters?.map((filter) => (
            <div key={filter.name}>
              <label
                htmlFor={`filter-${filter.name}`}
                className="mb-1 block text-xs font-medium text-muted"
              >
                {filter.label}
              </label>
              <select
                id={`filter-${filter.name}`}
                value={filters[filter.name] ?? ''}
                onChange={(event) =>
                  setFilters((current) => ({ ...current, [filter.name]: event.target.value }))
                }
                className="min-h-11 rounded-lg border border-border-strong bg-background px-3 text-sm"
              >
                <option value="">{t('filters.all')}</option>
                {filter.options.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
          ))}

          {isFetching ? (
            <span className="flex min-h-11 items-center" aria-live="polite">
              <LoaderCircle className="size-4 animate-spin text-muted" aria-hidden="true" />
              <span className="sr-only">{t('states.loading')}</span>
            </span>
          ) : null}
        </div>
      ) : null}

      {selectedRows.length ? (
        <div
          role="toolbar"
          aria-label="إجراءات على المحدَّد"
          className="mb-3 flex min-h-11 flex-wrap items-center gap-2 rounded-xl border border-border bg-surface-subtle px-4 py-2 text-sm"
        >
          <span className="font-medium">
            حُدِّد <span className="num">{selectedRows.length}</span>
          </span>
          <button
            type="button"
            onClick={() => setSelected(new Set())}
            className="min-h-9 rounded px-2 text-muted hover:text-foreground"
          >
            إلغاء التحديد
          </button>
          <span className="ms-auto flex flex-wrap gap-2">
            {config.publishAction && editable ? (
              <>
                <Button
                  variant="secondary"
                  size="sm"
                  loading={bulkBusy}
                  onClick={() =>
                    runBulk(
                      (row) => publish.mutateAsync({ id: identifierOf(config, row), next: true }),
                      'نُشر',
                    )
                  }
                >
                  <Eye className="size-4" aria-hidden="true" />
                  {t('actions.publish')}
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  loading={bulkBusy}
                  onClick={() =>
                    runBulk(
                      (row) => publish.mutateAsync({ id: identifierOf(config, row), next: false }),
                      'أُلغي نشر',
                    )
                  }
                >
                  <EyeOff className="size-4" aria-hidden="true" />
                  {t('actions.unpublish')}
                </Button>
              </>
            ) : null}
            {canDeleteRows ? (
              <Button variant="danger" size="sm" onClick={() => setConfirmBulk(true)}>
                <Trash2 className="size-4" aria-hidden="true" />
                حذف المحدَّد
              </Button>
            ) : null}
          </span>
        </div>
      ) : null}

      <div className="overflow-x-auto rounded-xl border border-border bg-surface shadow-subtle">
        <table className="w-full min-w-[40rem] text-sm">
          <caption className="sr-only">{config.title}</caption>
          <thead>
            <tr className="border-b border-border bg-surface-hover text-xs text-muted">
              {selectable ? (
                <th scope="col" className="w-10 ps-4">
                  <input
                    ref={headerCheckbox}
                    type="checkbox"
                    checked={allSelected}
                    onChange={toggleAll}
                    disabled={!rows.length}
                    aria-label="تحديد كل عناصر الصفحة"
                    className="size-4 accent-primary"
                  />
                </th>
              ) : null}
              {config.columns.map((column) => (
                <th
                  key={column.name}
                  scope="col"
                  className={cn(
                    'px-4 py-3 text-start font-medium',
                    column.type === 'number' && 'num',
                  )}
                  aria-sort={
                    ordering === column.name
                      ? 'ascending'
                      : ordering === `-${column.name}`
                        ? 'descending'
                        : undefined
                  }
                >
                  {column.sortable ? (
                    <button
                      type="button"
                      onClick={() => toggleSort(column.name)}
                      className="-mx-1 inline-flex items-center gap-1 rounded px-1 hover:text-foreground"
                    >
                      {column.label}
                      {/* الأيقونة على العمود المفروز فقط (§7) */}
                      {ordering === column.name ? (
                        <ArrowUp className="size-3.5" aria-hidden="true" />
                      ) : ordering === `-${column.name}` ? (
                        <ArrowDown className="size-3.5" aria-hidden="true" />
                      ) : null}
                    </button>
                  ) : (
                    column.label
                  )}
                </th>
              ))}
              {/* [بند 7] عمود الإجراءات بمحاذاة النهاية المنطقية */}
              <th scope="col" className="px-4 py-3 text-end font-medium">
                {t('table.actions')}
              </th>
            </tr>
          </thead>

          <tbody>
            {isLoading ? (
              Array.from({ length: 5 }).map((_, index) => (
                <tr key={index} className="border-b border-border last:border-0">
                  {selectable ? <td className="ps-4" /> : null}
                  {config.columns.map((column) => (
                    <td key={column.name} className="px-4 py-3.5">
                      <div className="h-4 animate-pulse rounded bg-surface-hover" />
                    </td>
                  ))}
                  <td className="px-4 py-3.5">
                    <div className="ms-auto h-4 w-16 animate-pulse rounded bg-surface-hover" />
                  </td>
                </tr>
              ))
            ) : isError ? (
              <tr>
                <td colSpan={config.columns.length + (selectable ? 2 : 1)} className="p-0">
                  {/* [بند 10] المكوّن المشترك بدل نسخة خاصة داخل الخلية */}
                  <ErrorState
                    bare
                    title={t('states.errorTitle')}
                    body={toApiError(error).detail}
                    action={
                      <Button variant="secondary" onClick={() => refetch()}>
                        {t('actions.retry')}
                      </Button>
                    }
                  />
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={config.columns.length + (selectable ? 2 : 1)} className="p-0">
                  <EmptyState
                    bare
                    title={t('states.emptyTitle')}
                    body={config.emptyHint ?? t('states.emptyBody')}
                    action={
                      canCreate ? (
                        <Button onClick={openCreate}>
                          <Plus className="size-4" aria-hidden="true" />
                          {t('actions.createFirst')}
                        </Button>
                      ) : undefined
                    }
                  />
                </td>
              </tr>
            ) : (
              rows.map((row) => (
                <tr
                  key={row.id}
                  aria-selected={selectable ? selected.has(identifierOf(config, row)) : undefined}
                  className={cn(
                    'border-b border-border last:border-0 hover:bg-surface-hover',
                    // §1: التحديد خلفية + شريط على البداية، مستقل عن الحالة والتركيز
                    selected.has(identifierOf(config, row)) &&
                      'bg-primary-soft/60 shadow-[inset_3px_0_0_rgb(var(--primary))] rtl:shadow-[inset_-3px_0_0_rgb(var(--primary))]',
                  )}
                >
                  {selectable ? (
                    <td className="ps-4">
                      <input
                        type="checkbox"
                        checked={selected.has(identifierOf(config, row))}
                        onChange={() => toggleRow(identifierOf(config, row))}
                        aria-label={`تحديد ${String(row[config.columns[0]?.name ?? ''] ?? row.id)}`}
                        className="size-4 accent-primary"
                      />
                    </td>
                  ) : null}
                  {config.columns.map((column, columnIndex) => (
                    // [بند 7] حشوة رأسية 14px تناسب ارتفاع السطر العربي
                    <td
                      key={column.name}
                      className={cn(
                        'px-4 py-3.5',
                        columnIndex === 0 ? 'max-w-md' : 'max-w-64',
                        column.type === 'number' && 'num',
                      )}
                    >
                      {/* العمود الأول يفتح التعديل: زر القلم وحده هدف صغير
                          في طرف الصف، والمتوقع أن يُنقر اسم العنصر نفسه */}
                      {columnIndex === 0 ? (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(identifierOf(config, row));
                            setFormOpen(true);
                          }}
                          className="w-full rounded text-start font-medium hover:text-primary hover:underline"
                        >
                          <RichCell column={column} row={row} locale={locale} t={t} />
                        </button>
                      ) : (
                        <RichCell column={column} row={row} locale={locale} t={t} />
                      )}
                    </td>
                  ))}
                  <td className="px-4 py-3.5">
                    <div
                      className={cn(
                        '-me-2 flex items-center justify-end gap-0.5',
                        selectedRows.length && 'pointer-events-none opacity-40',
                      )}
                      aria-hidden={selectedRows.length ? true : undefined}
                    >
                      <IconButton
                        label={t('actions.edit')}
                        onClick={() => {
                          setEditingId(identifierOf(config, row));
                          setFormOpen(true);
                        }}
                      >
                        <Pencil className="size-4" aria-hidden="true" />
                      </IconButton>

                      {(() => {
                        const path = config.publicPath?.(row);
                        return path ? (
                          <a
                            href={`/ar${path}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label="عرضه في الموقع (نافذة جديدة)"
                            title="عرضه في الموقع"
                            className="grid size-11 place-items-center rounded-lg text-muted transition-colors duration-fast hover:bg-surface-hover hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <ExternalLink className="size-4" aria-hidden="true" />
                          </a>
                        ) : null;
                      })()}

                      {config.publishAction && editable ? (
                        <IconButton
                          label={row.is_published ? t('actions.unpublish') : t('actions.publish')}
                          onClick={() => onTogglePublish(row)}
                        >
                          {row.is_published ? (
                            <EyeOff className="size-4" aria-hidden="true" />
                          ) : (
                            <Eye className="size-4" aria-hidden="true" />
                          )}
                        </IconButton>
                      ) : null}

                      {editable && config.canDelete !== false ? (
                        <IconButton
                          label={t('actions.delete')}
                          tone="danger"
                          onClick={() => setConfirmDelete(row)}
                        >
                          <Trash2 className="size-4" aria-hidden="true" />
                        </IconButton>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <Pagination
        page={data?.current_page ?? page}
        totalPages={totalPages}
        count={data?.count ?? 0}
        onPageChange={setPage}
      />

      <ResourceForm
        config={config}
        itemId={editingId}
        open={formOpen}
        onClose={() => setFormOpen(false)}
      />

      {confirmBulk ? (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-background/80 p-4 backdrop-blur-sm"
          role="alertdialog"
          aria-modal="true"
          aria-label="حذف المحدَّد"
        >
          <div className="w-full max-w-sm rounded-xl border border-border bg-surface p-6 shadow-card">
            <TriangleAlert className="mb-3 size-6 shrink-0 text-danger" aria-hidden="true" />
            <h2 className="text-h3 font-semibold">
              حذف <span className="num">{selectedRows.length}</span> من {config.title}؟
            </h2>
            <ul className="mt-3 max-h-40 list-disc overflow-y-auto ps-5 text-sm text-muted">
              {selectedRows.map((row) => (
                <li key={String(row.id)}>{String(row[config.columns[0]?.name ?? ''] ?? row.id)}</li>
              ))}
            </ul>
            <p className="mt-3 text-sm text-muted">{t('confirmDelete.body')}</p>
            <div className="mt-6 flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setConfirmBulk(false)}>
                {t('actions.cancel')}
              </Button>
              <Button
                variant="danger"
                loading={bulkBusy}
                onClick={() =>
                  runBulk((row) => remove.mutateAsync(identifierOf(config, row)), 'حُذف')
                }
              >
                <Trash2 className="size-4" aria-hidden="true" />
                حذف <span className="num">{selectedRows.length}</span>
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      {confirmDelete ? (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-background/80 p-4 backdrop-blur-sm"
          role="alertdialog"
          aria-modal="true"
          aria-label={t('confirmDelete.title')}
        >
          <div className="w-full max-w-sm rounded-xl border border-border bg-surface p-6 shadow-card">
            <TriangleAlert className="mb-3 size-6 shrink-0 text-danger" aria-hidden="true" />
            {/* §15.4: الحوار يسمّي العنصر لا «العنصر» */}
            <h2 className="text-h3 font-semibold">
              {(() => {
                const name = String(confirmDelete[config.columns[0]?.name ?? ''] ?? '').trim();
                return name ? `حذف «${name}»؟` : t('confirmDelete.title');
              })()}
            </h2>
            <p className="mt-2 text-sm text-muted">{t('confirmDelete.body')}</p>
            <div className="mt-6 flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setConfirmDelete(null)}>
                {t('actions.cancel')}
              </Button>
              <Button
                variant="danger"
                loading={remove.isPending}
                onClick={() => onDelete(confirmDelete)}
              >
                <Trash2 className="size-4" aria-hidden="true" />
                {config.itemLabel ? `حذف ${config.itemLabel}` : t('actions.delete')}
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
