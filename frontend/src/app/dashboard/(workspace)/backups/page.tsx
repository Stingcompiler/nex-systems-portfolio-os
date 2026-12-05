'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArchiveRestore,
  DatabaseBackup,
  Download,
  LoaderCircle,
  ShieldAlert,
  Trash2,
  TriangleAlert,
  Upload,
  X,
} from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';

import { Button } from '@/components/ui/button';
import { PasswordInput } from '@/components/ui/password-input';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { ListSkeleton } from '@/features/dashboard/list-skeleton';
import { api, fieldError, toApiError, type ApiErrorPayload } from '@/lib/api/client';
import { cn } from '@/lib/utils/cn';

type Kind = 'backup' | 'uploaded' | 'pre-restore';

interface BackupItem {
  name: string;
  kind: Kind;
  size: number;
  modified_at: string;
  valid: boolean;
  created_at: string | null;
  created_by: string;
  site_url: string;
  records: number | null;
  media_files: number | null;
}

interface Inspection extends BackupItem {
  counts: Record<string, number>;
  db_vendor: string;
  media_bytes: number | null;
  warnings: string[];
}

interface RestoreResult {
  records: number | null;
  media_files: number;
  warnings: string[];
  safety_backup: BackupItem | null;
}

const API_BASE = process.env.NEXT_PUBLIC_API_URL || '/api/v1';
/** أقل من حد الطلب في Django (10MB) ومهلة الخادم على اتصال بطيء */
const CHUNK_SIZE = 8 * 1024 * 1024;
const CONFIRM_WORD = 'استعادة';

const KIND_LABEL: Record<Kind, string> = {
  backup: 'نسخة من هذا الخادم',
  uploaded: 'مرفوعة من جهاز',
  'pre-restore': 'نسخة أمان قبل استعادة',
};

const NUMBERING = { numberingSystem: 'latn' } as const;

function formatBytes(bytes: number | null | undefined) {
  if (bytes == null) return '—';
  const units = ['بايت', 'KB', 'MB', 'GB'];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${new Intl.NumberFormat('ar', { ...NUMBERING, maximumFractionDigits: unit ? 1 : 0 }).format(value)} ${units[unit]}`;
}

function formatWhen(value: string | null) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('ar', {
    dateStyle: 'medium',
    timeStyle: 'short',
    ...NUMBERING,
  }).format(date);
}

function formatCount(value: number | null | undefined) {
  return value == null ? '—' : new Intl.NumberFormat('ar', NUMBERING).format(value);
}

export default function BackupsPage() {
  const { user } = useAuth();
  const isSuperAdmin = Boolean(
    user && (user.role === 'super_admin' || user.permissions.includes('*')),
  );

  if (user && !isSuperAdmin) {
    return (
      <div className="rounded-lg border border-border bg-surface p-8 text-center">
        <ShieldAlert className="mx-auto mb-3 size-6 text-muted" aria-hidden="true" />
        <p className="font-medium">النسخ الاحتياطي متاح للمدير العام فقط.</p>
      </div>
    );
  }
  return <BackupsWorkspace />;
}

function BackupsWorkspace() {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [restoring, setRestoring] = useState<BackupItem | null>(null);
  const [deleting, setDeleting] = useState<BackupItem | null>(null);

  const list = useQuery({
    queryKey: ['backups'],
    queryFn: async () => {
      const { data } = await api.get<{
        results: BackupItem[];
        max_size_mb: number;
      }>('/backups/');
      return data;
    },
  });

  const create = useMutation({
    mutationFn: async () => (await api.post<BackupItem>('/backups/')).data,
    onSuccess: (item) => {
      toast.success(`أُنشئت النسخة (${formatBytes(item.size)})`);
      queryClient.invalidateQueries({ queryKey: ['backups'] });
    },
    onError: (error) => toast.error(toApiError(error).detail),
  });

  const remove = useMutation({
    mutationFn: async (name: string) => api.delete(`/backups/${name}/`),
    onSuccess: () => {
      toast.success('حُذفت النسخة');
      setDeleting(null);
      queryClient.invalidateQueries({ queryKey: ['backups'] });
    },
    onError: (error) => toast.error(toApiError(error).detail),
  });

  async function download(item: BackupItem) {
    // طلب عادي أولًا يجدّد رمز الدخول إن انتهى، فلا يُنزَّل ملف خطأ بدل النسخة
    try {
      await api.get('/backups/');
    } catch (error) {
      toast.error(toApiError(error).detail);
      return;
    }
    const link = document.createElement('a');
    link.href = `${API_BASE}/backups/${encodeURIComponent(item.name)}/download/`;
    link.download = item.name;
    document.body.appendChild(link);
    link.click();
    link.remove();
  }

  const items = list.data?.results ?? [];

  return (
    <div>
      <header className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-h2 font-semibold">النسخ الاحتياطي والاستعادة</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted">
            نسخة كاملة من بيانات الموقع وملفاته المرفوعة في ملف واحد. نزّلها واحفظها خارج الخادم،
            واستعدها هنا عند الحاجة أو بعد نقل الموقع إلى خادم آخر.
          </p>
        </div>
        <Button onClick={() => create.mutate()} loading={create.isPending}>
          {create.isPending ? null : <DatabaseBackup className="size-4" aria-hidden="true" />}
          {create.isPending ? 'جارٍ إنشاء النسخة…' : 'إنشاء نسخة الآن'}
        </Button>
      </header>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <section aria-labelledby="stored-heading" className="min-w-0">
          <h2 id="stored-heading" className="mb-3 text-h3 font-semibold">
            النسخ المحفوظة على الخادم
          </h2>
          {list.isLoading ? (
            <ListSkeleton rows={3} />
          ) : list.isError ? (
            <p role="alert" className="rounded-lg border border-danger/40 bg-danger/10 p-4 text-sm">
              {toApiError(list.error).detail}
            </p>
          ) : items.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border-strong bg-surface p-8 text-center">
              <p className="font-medium">لا توجد نسخ بعد</p>
              <p className="mt-1 text-sm text-muted">
                أنشئ أول نسخة الآن، أو ارفع نسخة من جهازك لاستعادتها.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-border rounded-lg border border-border bg-surface">
              {items.map((item) => (
                <li key={item.name} className="p-4">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">
                        {formatWhen(item.created_at ?? item.modified_at)}
                      </span>
                      <span
                        className={cn(
                          'rounded-full px-2 py-0.5 text-xs',
                          item.kind === 'pre-restore'
                            ? 'bg-pending-soft text-foreground'
                            : 'bg-surface-hover text-muted',
                        )}
                      >
                        {KIND_LABEL[item.kind]}
                      </span>
                      {!item.valid ? (
                        <span className="rounded-full bg-danger/10 px-2 py-0.5 text-xs text-danger">
                          ملف تالف
                        </span>
                      ) : null}
                    </p>
                    <p className="mt-1 flex flex-wrap gap-x-3 text-sm text-muted">
                      <span className="whitespace-nowrap">
                        الحجم <span className="num">{formatBytes(item.size)}</span>
                      </span>
                      <span className="whitespace-nowrap">
                        <span className="num">{formatCount(item.records)}</span> سجل
                      </span>
                      <span className="whitespace-nowrap">
                        <span className="num">{formatCount(item.media_files)}</span> ملف مرفوع
                      </span>
                      {item.created_by ? (
                        <span className="min-w-0 truncate" dir="ltr">
                          {item.created_by}
                        </span>
                      ) : null}
                    </p>
                    <p className="mt-0.5 truncate text-xs text-muted" dir="ltr">
                      {item.name}
                    </p>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button variant="secondary" size="sm" onClick={() => download(item)}>
                      <Download className="size-4" aria-hidden="true" />
                      تنزيل
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={!item.valid}
                      onClick={() => setRestoring(item)}
                    >
                      <ArchiveRestore className="size-4" aria-hidden="true" />
                      استعادة
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`حذف النسخة ${item.name}`}
                      onClick={() => setDeleting(item)}
                    >
                      <Trash2 className="size-4 text-danger" aria-hidden="true" />
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <aside className="space-y-6">
          <UploadCard
            maxSizeMb={list.data?.max_size_mb ?? 2048}
            onUploaded={(item) => {
              queryClient.invalidateQueries({ queryKey: ['backups'] });
              setRestoring(item);
            }}
          />
          <section className="rounded-lg border border-border bg-surface p-5">
            <h2 className="mb-3 font-semibold">النقل إلى خادم آخر</h2>
            <ol className="list-decimal space-y-2 ps-5 text-sm leading-relaxed text-muted">
              <li>أنشئ نسخة هنا ونزّلها إلى جهازك.</li>
              <li>ثبّت الموقع على الخادم الجديد وأنشئ حساب مدير مؤقتًا.</li>
              <li>ادخل لوحة الخادم الجديد، ارفع الملف من «استعادة نسخة من جهازك»، ثم استعده.</li>
              <li>ادخل من جديد بحسابك الأصلي — الحساب المؤقت يُستبدل بالبيانات المستعادة.</li>
            </ol>
          </section>
        </aside>
      </div>

      {restoring ? (
        <RestoreDialog
          item={restoring}
          onClose={() => setRestoring(null)}
          onRestored={(result) => {
            // الجلسات فُرّغت مع البيانات: تحميل كامل لصفحة الدخول يمسح حالة
            // اللوحة القديمة، والرسالة تُعرض هناك
            const params = new URLSearchParams({
              restored: String(result.records ?? ''),
            });
            if (result.safety_backup) params.set('safety', result.safety_backup.name);
            window.location.replace(`/dashboard/login?${params.toString()}`);
          }}
        />
      ) : null}

      {deleting ? (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-background/80 p-4 backdrop-blur-sm"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="delete-backup-title"
        >
          <div className="w-full max-w-sm rounded-xl border border-border bg-surface p-6 shadow-card">
            <TriangleAlert className="mb-3 size-6 text-danger" aria-hidden="true" />
            <h2 id="delete-backup-title" className="text-h3 font-semibold">
              حذف نسخة {formatWhen(deleting.created_at ?? deleting.modified_at)}؟
            </h2>
            <p className="mt-2 text-sm text-muted">
              تُحذف من الخادم نهائيًا. النسخ التي نزّلتها إلى جهازك لا تتأثر.
            </p>
            <div className="mt-6 flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setDeleting(null)}>
                إلغاء
              </Button>
              <Button
                variant="danger"
                loading={remove.isPending}
                onClick={() => remove.mutate(deleting.name)}
              >
                <Trash2 className="size-4" aria-hidden="true" />
                حذف النسخة
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------- الرفع

function UploadCard({
  maxSizeMb,
  onUploaded,
}: {
  maxSizeMb: number;
  onUploaded: (item: BackupItem) => void;
}) {
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [fileName, setFileName] = useState('');

  async function upload(file: File) {
    if (!file.name.toLowerCase().endsWith('.zip') || file.size === 0) {
      toast.error('اختر ملف النسخة بامتداد ‎.zip');
      return;
    }
    if (file.size > maxSizeMb * 1024 * 1024) {
      toast.error(`الملف أكبر من الحد المسموح (${maxSizeMb} ميغابايت)`);
      return;
    }
    setFileName(file.name);
    setProgress(0);
    let uploadId = '';
    let offset = 0;
    let retries = 0;
    try {
      while (offset < file.size) {
        const end = Math.min(offset + CHUNK_SIZE, file.size);
        const form = new FormData();
        if (uploadId) form.append('upload_id', uploadId);
        form.append('offset', String(offset));
        form.append('final', end >= file.size ? 'true' : 'false');
        form.append('chunk', file.slice(offset, end), 'chunk');
        try {
          const { data } = await api.post<{
            upload_id: string;
            received: number;
            backup?: BackupItem;
          }>('/backups/upload/', form);
          uploadId = data.upload_id;
          offset = data.received;
          retries = 0;
          setProgress(Math.round((offset / file.size) * 100));
          if (data.backup) {
            toast.success('رُفعت النسخة وتحقّقنا من سلامتها');
            onUploaded(data.backup);
            return;
          }
        } catch (error) {
          const payload = toApiError(error) as ApiErrorPayload & {
            received?: number;
          };
          const status = (
            error as {
              response?: { status?: number; data?: { received?: number } };
            }
          ).response;
          // الخادم يرد بما وصله فعلًا: نستأنف منه بدل البدء من جديد
          if (status?.status === 409 && typeof status.data?.received === 'number') {
            offset = status.data.received;
            continue;
          }
          // انقطاع الشبكة: إعادة المحاولة للجزء نفسه حتى ثلاث مرات
          if (!status && retries < 3) {
            retries += 1;
            await new Promise((resolve) => setTimeout(resolve, 2000 * retries));
            continue;
          }
          throw new Error(payload.detail);
        }
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'تعذّر رفع الملف');
    } finally {
      setProgress(null);
      setFileName('');
      if (input.current) input.current.value = '';
    }
  }

  return (
    <section className="rounded-lg border border-border bg-surface p-5">
      <h2 className="mb-1 font-semibold">استعادة نسخة من جهازك</h2>
      <p className="mb-4 text-sm text-muted">
        ارفع ملف ‎.zip نزّلته سابقًا من هذه الصفحة — من هذا الخادم أو من الخادم القديم.
      </p>
      <input
        ref={input}
        id="backup-file"
        type="file"
        accept=".zip,application/zip"
        className="sr-only"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void upload(file);
        }}
        disabled={progress !== null}
      />
      {progress === null ? (
        <label
          htmlFor="backup-file"
          className="inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-lg border border-primary/40 px-4 text-sm font-medium text-primary hover:bg-primary-soft"
        >
          <Upload className="size-4" aria-hidden="true" />
          اختر ملف النسخة
        </label>
      ) : (
        <div>
          <p className="mb-2 truncate text-sm" dir="ltr">
            {fileName}
          </p>
          <div
            className="h-2 overflow-hidden rounded-full bg-surface-hover"
            role="progressbar"
            aria-label="تقدّم الرفع"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progress}
          >
            <div
              className="h-full rounded-full bg-primary transition-[width]"
              style={{ width: `${progress}%` }}
            />
          </div>
          <p className="mt-2 text-xs text-muted">
            <span className="num">{progress}%</span> — لا تغلق الصفحة حتى يكتمل الرفع.
          </p>
        </div>
      )}
      <p className="mt-3 text-xs text-muted">
        الحد الأقصى <span className="num">{maxSizeMb}</span> ميغابايت. الرفع وحده لا يغيّر شيئًا: تُطلب
        الاستعادة بعده.
      </p>
    </section>
  );
}

// ---------------------------------------------------------------- الاستعادة

function RestoreDialog({
  item,
  onClose,
  onRestored,
}: {
  item: BackupItem;
  onClose: () => void;
  onRestored: (result: RestoreResult) => void;
}) {
  const [confirm, setConfirm] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<ApiErrorPayload | null>(null);

  const inspection = useQuery({
    queryKey: ['backup-inspect', item.name],
    queryFn: async () => (await api.get<Inspection>(`/backups/${item.name}/inspect/`)).data,
    retry: false,
  });

  const restore = useMutation({
    mutationFn: async () =>
      (
        await api.post<RestoreResult>(`/backups/${item.name}/restore/`, {
          confirm,
          password,
        })
      ).data,
    onSuccess: onRestored,
    onError: (caught) => setError(toApiError(caught)),
  });

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    restore.mutate();
  }

  const ready = confirm.trim() === CONFIRM_WORD && password.length > 0 && inspection.isSuccess;
  const busy = restore.isPending;

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-background/80 p-4 backdrop-blur-sm"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="restore-title"
    >
      <form
        onSubmit={onSubmit}
        className="w-full max-w-lg rounded-xl border border-border bg-surface p-6 shadow-card"
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h2 id="restore-title" className="text-h3 font-semibold">
              استعادة نسخة {formatWhen(item.created_at ?? item.modified_at)}
            </h2>
            <p className="mt-1 truncate text-xs text-muted" dir="ltr">
              {item.name}
            </p>
          </div>
          {!busy ? (
            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق"
              className="grid size-9 shrink-0 place-items-center rounded-md text-muted hover:bg-surface-hover"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          ) : null}
        </div>

        {inspection.isLoading ? (
          <p className="flex items-center gap-2 text-sm text-muted">
            <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
            نفحص الملف وتوافقه مع الموقع…
          </p>
        ) : inspection.isError ? (
          <p role="alert" className="rounded border border-danger/40 bg-danger/10 p-3 text-sm">
            {toApiError(inspection.error).detail}
          </p>
        ) : inspection.data ? (
          <dl className="grid grid-cols-2 gap-x-4 gap-y-2 rounded-lg bg-surface-subtle p-4 text-sm">
            <dt className="text-muted">السجلات</dt>
            <dd className="num">{formatCount(inspection.data.records)}</dd>
            <dt className="text-muted">الملفات المرفوعة</dt>
            <dd>
              <span className="num">{formatCount(inspection.data.media_files)}</span>
              {' · '}
              <span className="num">{formatBytes(inspection.data.media_bytes)}</span>
            </dd>
            <dt className="text-muted">من موقع</dt>
            <dd className="truncate" dir="ltr">
              {inspection.data.site_url || '—'}
            </dd>
            <dt className="text-muted">أنشأها</dt>
            <dd className="truncate" dir="ltr">
              {inspection.data.created_by || '—'}
            </dd>
          </dl>
        ) : null}

        {inspection.data?.warnings.map((warning) => (
          <p
            key={warning}
            className="mt-3 rounded border border-pending-border bg-pending-soft p-3 text-sm"
          >
            {warning}
          </p>
        ))}

        <div className="mt-4 rounded-lg border border-danger/40 bg-danger/5 p-4 text-sm leading-relaxed">
          <p className="flex items-center gap-2 font-semibold text-danger">
            <TriangleAlert className="size-4 shrink-0" aria-hidden="true" />
            تستبدل الاستعادة كل بيانات الموقع الحالية
          </p>
          <ul className="mt-2 list-disc space-y-1 ps-5 text-muted">
            <li>المشاريع والطلبات والعملاء والمستخدمون يصبحون كما في النسخة.</li>
            <li>نأخذ نسخة أمان من الوضع الحالي أولًا، فيمكن التراجع منها.</li>
            <li>يخرج الجميع بعدها، وتدخل بحسابك الموجود في النسخة.</li>
          </ul>
        </div>

        {error && !Object.keys(error.errors).length ? (
          <p role="alert" className="mt-4 rounded border border-danger/40 bg-danger/10 p-3 text-sm">
            {error.detail}
          </p>
        ) : null}

        <div className="mt-4">
          <label htmlFor="restore-confirm" className="mb-1.5 block text-sm font-medium">
            اكتب «{CONFIRM_WORD}» للتأكيد
          </label>
          <input
            id="restore-confirm"
            autoComplete="off"
            value={confirm}
            onChange={(event) => setConfirm(event.target.value)}
            disabled={busy}
            aria-invalid={Boolean(error && fieldError(error, 'confirm'))}
            className="min-h-11 w-full rounded border border-border-strong bg-background px-3 text-sm"
          />
          {error && fieldError(error, 'confirm') ? (
            <p className="mt-1 text-sm text-danger">{fieldError(error, 'confirm')}</p>
          ) : null}
        </div>

        <div className="mt-4">
          <label htmlFor="restore-password" className="mb-1.5 block text-sm font-medium">
            كلمة مرورك الحالية
          </label>
          <PasswordInput
            id="restore-password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            disabled={busy}
            aria-invalid={Boolean(error && fieldError(error, 'password'))}
            className="min-h-11 w-full rounded border border-border-strong bg-background px-3 text-sm"
          />
          {error && fieldError(error, 'password') ? (
            <p className="mt-1 text-sm text-danger">{fieldError(error, 'password')}</p>
          ) : null}
        </div>

        {busy ? (
          <p className="mt-4 flex items-center gap-2 text-sm text-muted" role="status">
            <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
            جارٍ الاستعادة — لا تغلق الصفحة. قد تستغرق دقيقة.
          </p>
        ) : null}

        <div className="mt-6 flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose} disabled={busy}>
            إلغاء
          </Button>
          <Button type="submit" variant="danger" loading={busy} disabled={!ready}>
            {busy ? null : <ArchiveRestore className="size-4" aria-hidden="true" />}
            استعادة النسخة
          </Button>
        </div>
      </form>
    </div>
  );
}
