'use client';

import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Copy,
  Folder,
  ImageOff,
  LoaderCircle,
  Search,
  Trash2,
  TriangleAlert,
  Upload,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState, type DragEvent } from 'react';

import { ListSkeleton } from '@/features/dashboard/list-skeleton';
import { useToast } from '@/contexts/ToastContext';
import { formatBytes, MediaThumb } from '@/features/dashboard/media/media-picker';
import { api, toApiError } from '@/lib/api/client';
import type { Paginated } from '@/lib/api/types';
import { cn } from '@/lib/utils/cn';

const PAGE_SIZE = 40;

const TYPE_FILTERS = [
  { value: '', label: 'كل الأنواع' },
  { value: 'image', label: 'صور' },
  { value: 'document', label: 'مستندات' },
  { value: 'archive', label: 'أرشيف' },
  { value: 'video', label: 'فيديو' },
];

interface MediaFile {
  id: number;
  url: string;
  thumbnail_url: string;
  alt: string;
  title_ar: string;
  title_en: string;
  alt_ar: string;
  alt_en: string;
  folder: number | null;
  folder_path: string;
  original_name: string;
  file_type: string;
  size: number;
  width: number | null;
  height: number | null;
  created_at: string;
}

interface MediaFolder {
  id: number;
  name: string;
  path: string;
  file_count: number;
}

interface Usage {
  model: string;
  field: string;
  title: string;
  href: string;
}

/** «الكل» أو «بلا مجلد» أو رقم مجلد. */
type FolderFilter = 'all' | 'root' | number;

function useDebounced<T>(value: T, delay = 300) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

export default function MediaLibraryPage() {
  const toast = useToast();
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [search, setSearch] = useState('');
  const [fileType, setFileType] = useState('');
  const [missingAlt, setMissingAlt] = useState(false);
  const [folder, setFolder] = useState<FolderFilter>('all');
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState<{ done: number; total: number } | null>(null);
  const opener = useRef<HTMLElement | null>(null);

  const term = useDebounced(search.trim());
  // أي تغيير في المرشحات يعيد إلى الصفحة الأولى — وإلا بقيت على صفحة 3 من نتائج أقل
  useEffect(() => setPage(1), [term, fileType, missingAlt, folder]);

  const list = useQuery({
    queryKey: ['media', 'library', { term, fileType, missingAlt, folder, page }],
    queryFn: async () => {
      const { data } = await api.get<Paginated<MediaFile>>('/media/', {
        params: {
          page,
          page_size: PAGE_SIZE,
          ...(term ? { search: term } : {}),
          ...(fileType ? { file_type: fileType } : {}),
          ...(missingAlt ? { missing_alt: 'true' } : {}),
          ...(folder === 'root' ? { in_root: 'true' } : {}),
          ...(typeof folder === 'number' ? { folder } : {}),
        },
      });
      return data;
    },
    placeholderData: keepPreviousData,
  });

  const folders = useQuery({
    queryKey: ['media', 'folders'],
    queryFn: async () => {
      const { data } = await api.get<Paginated<MediaFolder>>('/media/folders/', {
        params: { page_size: 200 },
      });
      return data.results;
    },
  });

  const items = list.data?.results ?? [];
  const selected = items.find((item) => item.id === selectedId) ?? null;
  const pages = Math.max(1, Math.ceil((list.data?.count ?? 0) / PAGE_SIZE));

  /** رفع متتابع إلى المجلد الحالي، والنتيجة «رُفع X من Y» لا «اكتمل» مهما حدث. */
  async function onUpload(files: FileList | File[] | null) {
    const queue = Array.from(files ?? []);
    if (!queue.length) return;
    let succeeded = 0;
    setUploading({ done: 0, total: queue.length });
    for (const [index, file] of queue.entries()) {
      const form = new FormData();
      form.append('file', file);
      if (typeof folder === 'number') form.append('folder', String(folder));
      try {
        await api.post('/media/upload/', form);
        succeeded += 1;
      } catch (error) {
        toast.error(`${file.name}: ${toApiError(error).detail}`);
      }
      setUploading({ done: index + 1, total: queue.length });
    }
    setUploading(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
    queryClient.invalidateQueries({ queryKey: ['media'] });
    const summary = `رُفع ${succeeded} من ${queue.length}`;
    if (succeeded === queue.length) toast.success(summary);
    else toast.error(summary);
  }

  function onDrop(event: DragEvent) {
    event.preventDefault();
    setDragging(false);
    onUpload(event.dataTransfer.files);
  }

  function open(item: MediaFile, element: HTMLElement) {
    opener.current = element;
    setSelectedId(item.id);
  }

  function close() {
    setSelectedId(null);
    // التركيز يعود إلى البطاقة التي فتحت الدرج: مستخدم لوحة المفاتيح لا يضيع
    opener.current?.focus();
  }

  return (
    <div
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes('Files')) return;
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(event) => {
        if (event.currentTarget === event.target) setDragging(false);
      }}
      onDrop={onDrop}
      className="relative"
    >
      <header className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-h2 font-semibold">مكتبة الوسائط</h1>
          <p className="mt-1 text-sm text-muted">
            الصور والملفات المستخدمة في المحتوى. اسحب الملفات إلى هنا لرفعها.
          </p>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          multiple
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(event) => onUpload(event.target.files)}
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={uploading !== null}
          className="inline-flex min-h-11 items-center gap-2 rounded bg-primary px-4 text-sm font-medium text-primary-foreground disabled:opacity-60"
        >
          {uploading ? (
            <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
          ) : (
            <Upload className="size-4" aria-hidden="true" />
          )}
          {uploading ? (
            <span className="num">
              {uploading.done} / {uploading.total}
            </span>
          ) : (
            'رفع ملفات'
          )}
        </button>
      </header>

      {folders.data?.length ? (
        <nav aria-label="المجلدات" className="mb-3 flex flex-wrap gap-2">
          <FolderChip active={folder === 'all'} onClick={() => setFolder('all')}>
            كل الملفات
          </FolderChip>
          <FolderChip active={folder === 'root'} onClick={() => setFolder('root')}>
            بلا مجلد
          </FolderChip>
          {folders.data.map((item) => (
            <FolderChip
              key={item.id}
              active={folder === item.id}
              onClick={() => setFolder(item.id)}
            >
              <Folder className="size-3.5" aria-hidden="true" />
              {item.path}
              <span className="num text-xs opacity-70">{item.file_count}</span>
            </FolderChip>
          ))}
        </nav>
      ) : null}

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative min-w-56 flex-1">
          <Search
            className="pointer-events-none absolute inset-y-0 start-3 my-auto size-4 text-muted"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="ابحث بالاسم أو النص البديل"
            aria-label="بحث في الوسائط"
            className="min-h-11 w-full rounded border border-border-strong bg-background ps-9 pe-3 text-sm"
          />
        </div>
        <select
          value={fileType}
          onChange={(event) => setFileType(event.target.value)}
          aria-label="نوع الملف"
          className="min-h-11 rounded border border-border-strong bg-background px-3 text-sm"
        >
          {TYPE_FILTERS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded border border-border-strong px-3 text-sm">
          <input
            type="checkbox"
            checked={missingAlt}
            onChange={(event) => setMissingAlt(event.target.checked)}
            className="size-4"
          />
          صور بلا نص بديل
        </label>
      </div>

      {list.isLoading ? (
        <ListSkeleton />
      ) : list.isError ? (
        <div
          role="alert"
          className="rounded-lg border border-danger/30 bg-danger/5 p-6 text-center"
        >
          <p className="mb-3 text-sm">تعذّر تحميل الملفات.</p>
          <button
            type="button"
            onClick={() => list.refetch()}
            className="inline-flex min-h-11 items-center rounded border border-border px-4 text-sm"
          >
            إعادة المحاولة
          </button>
        </div>
      ) : items.length ? (
        <>
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {items.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={(event) => open(item, event.currentTarget)}
                  className={cn(
                    'w-full overflow-hidden rounded-lg border bg-surface text-start transition-colors',
                    selectedId === item.id
                      ? 'border-primary'
                      : 'border-border hover:border-primary/50',
                  )}
                >
                  <span className="relative block aspect-square bg-surface-hover">
                    {item.file_type === 'image' ? (
                      <MediaThumb media={item} className="size-full" />
                    ) : (
                      <span className="grid size-full place-items-center text-xs uppercase text-muted">
                        {item.file_type}
                      </span>
                    )}
                    {item.file_type === 'image' && !item.alt_ar ? (
                      <span
                        className="absolute end-1.5 top-1.5 inline-flex items-center gap-1 rounded bg-background/90 px-1.5 py-0.5 text-warning"
                        title="بلا نص بديل"
                      >
                        <ImageOff className="size-3" aria-hidden="true" />
                        <span className="sr-only">بلا نص بديل</span>
                      </span>
                    ) : null}
                  </span>
                  <span className="block truncate p-2 text-xs" title={item.original_name}>
                    {item.original_name}
                  </span>
                </button>
              </li>
            ))}
          </ul>

          {pages > 1 ? (
            <nav
              aria-label="صفحات الوسائط"
              className="mt-6 flex items-center justify-center gap-3 text-sm"
            >
              <button
                type="button"
                onClick={() => setPage((current) => current - 1)}
                disabled={page <= 1}
                className="inline-flex min-h-11 items-center rounded border border-border px-4 disabled:opacity-40"
              >
                السابق
              </button>
              <span className="text-muted">
                صفحة <span className="num">{page}</span> من <span className="num">{pages}</span> ·{' '}
                <span className="num">{list.data?.count}</span> ملفًا
              </span>
              <button
                type="button"
                onClick={() => setPage((current) => current + 1)}
                disabled={page >= pages}
                className="inline-flex min-h-11 items-center rounded border border-border px-4 disabled:opacity-40"
              >
                التالي
              </button>
            </nav>
          ) : null}
        </>
      ) : (
        <p className="rounded-lg border border-dashed border-border py-16 text-center text-muted">
          {term || fileType || missingAlt || folder !== 'all'
            ? 'لا ملفات تطابق هذا البحث.'
            : 'لا توجد ملفات. ارفع أول ملف أو اسحبه إلى هنا.'}
        </p>
      )}

      {dragging ? (
        // تغبيش خفيف يُسكت شبكة الصور خلف رسالة الإفلات. النص foreground لا primary:
        // التركوازي يحتاج عتامة ≈0.99 فوق صورة داكنة ليبلغ 4.5:1 (تدقيق الزجاج)
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-4 z-40 grid place-items-center rounded-2xl border-2 border-dashed border-primary bg-background/85 text-lg font-medium text-foreground backdrop-blur-sm"
        >
          أفلت الملفات لرفعها
          {typeof folder === 'number'
            ? ` إلى «${folders.data?.find((item) => item.id === folder)?.path ?? ''}»`
            : ''}
        </div>
      ) : null}

      {selected ? (
        <MediaDrawer
          key={selected.id}
          media={selected}
          onClose={close}
          onDeleted={() => {
            setSelectedId(null);
            queryClient.invalidateQueries({ queryKey: ['media'] });
          }}
        />
      ) : null}
    </div>
  );
}

function FolderChip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        'inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 text-sm',
        active
          ? 'border-primary bg-primary text-primary-foreground'
          : 'border-border text-muted hover:text-foreground',
      )}
    >
      {children}
    </button>
  );
}

const FIELD = 'min-h-11 w-full rounded border border-border-strong bg-background px-3 text-sm';

function MediaDrawer({
  media,
  onClose,
  onDeleted,
}: {
  media: MediaFile;
  onClose: () => void;
  onDeleted: () => void;
}) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const panelRef = useRef<HTMLDivElement>(null);
  const [form, setForm] = useState({
    alt_ar: media.alt_ar,
    alt_en: media.alt_en,
    title_ar: media.title_ar,
    title_en: media.title_en,
  });
  // خطوة الحذف: لا شيء ← تأكيد عادي ← تأكيد قسري (الملف مستخدم)
  const [confirm, setConfirm] = useState<'none' | 'plain' | 'force'>('none');

  const dirty = (Object.keys(form) as (keyof typeof form)[]).some(
    (key) => form[key] !== media[key],
  );

  useEffect(() => {
    panelRef.current?.focus();
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const usages = useQuery({
    queryKey: ['media', 'usages', media.id],
    queryFn: async () => {
      const { data } = await api.get<{ count: number; results: Usage[] }>(
        `/media/${media.id}/usages/`,
      );
      return data;
    },
  });

  const save = useMutation({
    mutationFn: async () => {
      await api.patch(`/media/${media.id}/`, form);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['media'] });
      toast.success('حُفظت البيانات');
    },
    onError: (error) => toast.error(toApiError(error).detail),
  });

  const remove = useMutation({
    mutationFn: async (force: boolean) => {
      await api.delete(`/media/${media.id}/${force ? '?force=true' : ''}`);
    },
    onSuccess: () => {
      toast.success('حُذف الملف');
      onDeleted();
    },
    onError: (error) => {
      const payload = toApiError(error);
      // 409: الملف مستخدم (الخادم يعدّ العلاقات الفعلية) — تأكيد قسري بقائمة الاستخدام
      if (payload.code === 'media_in_use') {
        setConfirm('force');
        usages.refetch();
      } else {
        toast.error(payload.detail);
      }
    },
  });

  async function copyUrl() {
    const absolute = new URL(media.url, window.location.origin).toString();
    try {
      await navigator.clipboard.writeText(absolute);
      toast.success('نُسخ الرابط');
    } catch {
      toast.error('تعذّر النسخ — انسخ الرابط يدويًا');
    }
  }

  const usageCount = usages.data?.count ?? 0;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end glass-scrim"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={`تفاصيل الملف ${media.original_name}`}
        className="flex h-dvh w-full max-w-md flex-col overflow-y-auto border-s border-border bg-surface p-4 edge-light focus:outline-none"
      >
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="truncate text-sm font-semibold" title={media.original_name}>
            {media.original_name}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="inline-flex size-11 shrink-0 items-center justify-center rounded hover:bg-surface-hover"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>

        <div className="mb-4 aspect-video overflow-hidden rounded bg-surface-hover">
          {media.file_type === 'image' ? (
            <MediaThumb media={media} className="size-full !object-contain" />
          ) : (
            <span className="grid size-full place-items-center text-muted">{media.file_type}</span>
          )}
        </div>

        <dl className="space-y-2 text-sm">
          <div className="flex justify-between gap-3">
            <dt className="text-muted">الحجم</dt>
            <dd className="num">{formatBytes(media.size)}</dd>
          </div>
          {media.width ? (
            <div className="flex justify-between gap-3">
              <dt className="text-muted">الأبعاد</dt>
              <dd className="num" dir="ltr">
                {media.width}×{media.height}
              </dd>
            </div>
          ) : null}
          {media.folder_path ? (
            <div className="flex justify-between gap-3">
              <dt className="text-muted">المجلد</dt>
              <dd>{media.folder_path}</dd>
            </div>
          ) : null}
        </dl>

        <button
          type="button"
          onClick={copyUrl}
          className="mt-3 inline-flex min-h-11 items-center justify-center gap-2 rounded border border-border px-4 text-sm hover:bg-surface-hover"
        >
          <Copy className="size-4" aria-hidden="true" />
          نسخ رابط الملف
        </button>

        <form
          className="mt-5 space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            save.mutate();
          }}
        >
          <h3 className="text-sm font-semibold">النص البديل والعنوان</h3>
          {media.file_type === 'image' ? (
            <p className="text-xs text-muted">
              النص البديل يقرؤه قارئ الشاشة ومحركات البحث: صف ما في الصورة في جملة.
            </p>
          ) : null}
          {(
            [
              ['alt_ar', 'النص البديل (عربي)', 'rtl'],
              ['alt_en', 'النص البديل (إنجليزي)', 'ltr'],
              ['title_ar', 'العنوان (عربي)', 'rtl'],
              ['title_en', 'العنوان (إنجليزي)', 'ltr'],
            ] as const
          ).map(([key, label, dir]) => (
            <div key={key}>
              <label htmlFor={`media-${key}`} className="mb-1 block text-xs text-muted">
                {label}
              </label>
              <input
                id={`media-${key}`}
                dir={dir}
                value={form[key]}
                onChange={(event) => setForm({ ...form, [key]: event.target.value })}
                className={FIELD}
              />
            </div>
          ))}
          <button
            type="submit"
            disabled={!dirty || save.isPending}
            className="inline-flex min-h-11 items-center gap-2 rounded bg-primary px-4 text-sm font-medium text-primary-foreground disabled:opacity-50"
          >
            {save.isPending ? (
              <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
            ) : null}
            حفظ
          </button>
        </form>

        <section className="mt-6" aria-labelledby="media-usages">
          <h3 id="media-usages" className="mb-2 text-sm font-semibold">
            أين يُستخدم
          </h3>
          {usages.isLoading ? (
            <p className="text-sm text-muted">جارٍ الفحص…</p>
          ) : usages.isError ? (
            <p className="text-sm text-danger">تعذّر فحص الاستخدام.</p>
          ) : usageCount ? (
            <ul className="space-y-1.5 text-sm">
              {usages.data?.results.map((usage, index) => (
                <li key={index} className="rounded border border-border p-2">
                  <span className="text-xs text-muted">
                    {usage.model} · {usage.field}
                  </span>
                  {usage.href ? (
                    <Link href={usage.href} className="block text-primary hover:underline">
                      {usage.title}
                    </Link>
                  ) : (
                    <span className="block">{usage.title}</span>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted">غير مستخدم في أي محتوى.</p>
          )}
        </section>

        <div className="mt-auto pt-6">
          {confirm === 'force' ? (
            <div className="rounded border border-danger/30 bg-danger/5 p-3">
              <p className="mb-3 flex items-start gap-2 text-sm">
                <TriangleAlert className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden="true" />
                <span>
                  هذا الملف مستخدم في <span className="num">{usageCount}</span> عنصرًا. الحذف قد يترك
                  مربعات فارغة في المحتوى المنشور.
                </span>
              </p>
              <DeleteActions
                label="حذف رغم ذلك"
                pending={remove.isPending}
                onCancel={() => setConfirm('none')}
                onConfirm={() => remove.mutate(true)}
              />
            </div>
          ) : confirm === 'plain' ? (
            <div className="rounded border border-danger/30 bg-danger/5 p-3">
              <p className="mb-3 text-sm">حذف الملف نهائيًا؟ لا يمكن التراجع.</p>
              <DeleteActions
                label="حذف"
                pending={remove.isPending}
                onCancel={() => setConfirm('none')}
                onConfirm={() => remove.mutate(false)}
              />
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirm(usageCount ? 'force' : 'plain')}
              className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded border border-danger/40 px-4 text-sm font-medium text-danger hover:bg-danger/10"
            >
              <Trash2 className="size-4" aria-hidden="true" />
              حذف الملف
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function DeleteActions({
  label,
  pending,
  onCancel,
  onConfirm,
}: {
  label: string;
  pending: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <div className="flex justify-end gap-2">
      <button
        type="button"
        onClick={onCancel}
        className="inline-flex min-h-11 items-center rounded border border-border px-4 text-sm"
      >
        تراجع
      </button>
      <button
        type="button"
        onClick={onConfirm}
        disabled={pending}
        className="inline-flex min-h-11 items-center gap-2 rounded bg-danger px-4 text-sm font-medium text-danger-foreground disabled:opacity-60"
      >
        {pending ? <LoaderCircle className="size-4 animate-spin" aria-hidden="true" /> : null}
        {label}
      </button>
    </div>
  );
}
