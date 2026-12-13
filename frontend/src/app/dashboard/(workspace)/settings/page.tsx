'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { LoaderCircle, Save } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';

import { ListSkeleton } from '@/features/dashboard/list-skeleton';
import { useToast } from '@/contexts/ToastContext';
import { ResourceField, type FormValues } from '@/features/dashboard/resource/fields';
import type { FieldConfig } from '@/features/dashboard/resource/types';
import { api, toApiError } from '@/lib/api/client';
import { useOnline } from '@/lib/hooks/use-online';
import { cn } from '@/lib/utils/cn';
import { IndicatorTrack } from '@/components/ui/indicator-track';

const TABS = [
  { key: 'identity', label: 'الهوية' },
  { key: 'owner', label: 'المطوّر' },
  { key: 'contact', label: 'التواصل' },
  { key: 'seo', label: 'SEO' },
  { key: 'operation', label: 'التشغيل' },
] as const;

const FIELDS: (FieldConfig & { tab: string; endpoint?: 'settings' | 'seo' })[] = [
  { name: 'site_name', label: 'اسم الموقع', type: 'bilingual-text', tab: 'identity' },
  { name: 'tagline', label: 'الشعار النصي', type: 'bilingual-text', tab: 'identity' },
  { name: 'logo_light', label: 'الشعار (وضع فاتح)', type: 'media', tab: 'identity' },
  { name: 'logo_dark', label: 'الشعار (وضع داكن)', type: 'media', tab: 'identity' },
  { name: 'favicon', label: 'أيقونة الموقع', type: 'media', tab: 'identity' },

  { name: 'owner_name', label: 'اسم المطوّر', type: 'bilingual-text', tab: 'owner' },
  { name: 'owner_title', label: 'المسمى المهني', type: 'bilingual-text', tab: 'owner' },
  {
    name: 'owner_bio',
    label: 'النبذة',
    type: 'bilingual-textarea',
    tab: 'owner',
    help: 'قسم «نبذة» في الرئيسية مخفي حتى تُملأ.',
  },
  { name: 'owner_photo', label: 'الصورة الشخصية', type: 'media', tab: 'owner' },
  { name: 'cv_ar', label: 'السيرة الذاتية (عربي)', type: 'media', tab: 'owner' },
  { name: 'cv_en', label: 'السيرة الذاتية (إنجليزي)', type: 'media', tab: 'owner' },

  { name: 'email', label: 'البريد', type: 'email', tab: 'contact' },
  { name: 'phone', label: 'الهاتف', type: 'text', tab: 'contact' },
  {
    name: 'whatsapp',
    label: 'رقم واتساب',
    type: 'text',
    tab: 'contact',
    help: 'زر واتساب العائم لا يظهر بدون الرقم.',
  },
  {
    name: 'whatsapp_default_message',
    label: 'رسالة واتساب الافتراضية',
    type: 'bilingual-text',
    tab: 'contact',
  },
  { name: 'address', label: 'العنوان', type: 'bilingual-text', tab: 'contact' },
  { name: 'city', label: 'المدينة', type: 'text', tab: 'contact' },
  { name: 'country', label: 'الدولة', type: 'text', tab: 'contact' },

  {
    name: 'default_seo_title',
    label: 'عنوان SEO الافتراضي',
    type: 'bilingual-text',
    tab: 'seo',
    endpoint: 'seo',
  },
  {
    name: 'default_seo_description',
    label: 'وصف SEO الافتراضي',
    type: 'bilingual-textarea',
    tab: 'seo',
    endpoint: 'seo',
  },
  {
    name: 'default_og_image',
    label: 'صورة المشاركة الافتراضية',
    type: 'media',
    tab: 'seo',
    endpoint: 'seo',
    help: 'تظهر عند مشاركة رابط صفحة بلا صورة خاصة. صورة أفقية 1200×630 — الشعار أو الصورة المربعة تُتجاهل. فارغة = بطاقة تلقائية بالشعار والعنوان.',
  },
  { name: 'twitter_handle', label: 'حساب تويتر', type: 'text', tab: 'seo', endpoint: 'seo' },

  {
    name: 'default_language',
    label: 'اللغة الافتراضية',
    type: 'select',
    tab: 'operation',
    options: [
      { value: 'ar', label: 'العربية' },
      { value: 'en', label: 'English' },
    ],
  },
  {
    name: 'default_theme',
    label: 'الوضع الافتراضي',
    type: 'select',
    tab: 'operation',
    options: [
      { value: 'light', label: 'فاتح' },
      { value: 'dark', label: 'داكن' },
      { value: 'system', label: 'حسب النظام' },
    ],
  },
  {
    name: 'maintenance_mode',
    label: 'وضع الصيانة',
    type: 'switch',
    tab: 'operation',
    help: 'يحوّل الزوار إلى صفحة صيانة — المديرون يتصفحون طبيعيًا.',
  },
  {
    name: 'maintenance_message',
    label: 'رسالة الصيانة',
    type: 'bilingual-textarea',
    tab: 'operation',
  },
];

type SettingsField = (typeof FIELDS)[number];

/** مفاتيح الحقل في الحمولة: الحقل الثنائي يُرسل لغتيه */
function keysOf(field: SettingsField): string[] {
  return field.type === 'bilingual-text' || field.type === 'bilingual-textarea'
    ? [`${field.name}_ar`, `${field.name}_en`]
    : [field.name];
}

const FIELD_OF_KEY = new Map(FIELDS.flatMap((field) => keysOf(field).map((key) => [key, field])));

/** الفارغ والمفقود سواء: حقل لم يُلمس لا يُعدّ تغييرًا لأن الخادم أعاده null */
function normalize(key: string, value: unknown): unknown {
  if (value === undefined || value === null || value === '') {
    return FIELD_OF_KEY.get(key)?.type === 'media' ? null : '';
  }
  return value;
}

function sameValue(key: string, a: unknown, b: unknown): boolean {
  return JSON.stringify(normalize(key, a)) === JSON.stringify(normalize(key, b));
}

const ENDPOINTS = [
  { key: 'settings', url: '/settings/', label: 'الإعدادات العامة' },
  { key: 'seo', url: '/settings/seo/', label: 'إعدادات SEO' },
] as const;

export default function SettingsPage() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [activeTab, setActiveTab] = useState<string>('identity');
  const [values, setValues] = useState<FormValues>({});
  // آخر ما يعرفه الخادم — مرجع «ما الذي تغيّر» وسبب تحذير المغادرة
  const [baseline, setBaseline] = useState<FormValues>({});
  const [errors, setErrors] = useState<Record<string, string[]>>({});

  // ?tab=contact من بنود قائمة «جاهزية الموقع» في النظرة العامة
  useEffect(() => {
    const tab = new URLSearchParams(window.location.search).get('tab');
    if (tab && TABS.some((item) => item.key === tab)) setActiveTab(tab);
  }, []);

  const settings = useQuery({
    queryKey: ['site-settings', 'admin'],
    queryFn: async () => {
      const [general, seo] = await Promise.all([
        api.get('/settings/', { params: { full: 'true' } }),
        api.get('/settings/seo/', { params: { full: 'true' } }),
      ]);
      // الصور تُعاد ككائنات في المسلسل الإداري؛ نحتاج المعرّف فقط للحقول
      return { ...general.data, ...seo.data };
    },
  });

  const baselineRef = useRef(baseline);
  baselineRef.current = baseline;

  useEffect(() => {
    if (!settings.data) return;
    const flattened: FormValues = {};
    for (const [key, value] of Object.entries(settings.data)) {
      flattened[key] =
        value && typeof value === 'object' && 'id' in value ? (value as { id: number }).id : value;
    }
    const previous = baselineRef.current;
    // إعادة الجلب (بعد حفظ جزئي مثلًا) لا تمحو ما يكتبه المستخدم ولم يُحفظ بعد
    setValues((current) => {
      const merged = { ...flattened };
      for (const key of FIELD_OF_KEY.keys()) {
        if (key in current && !sameValue(key, current[key], previous[key])) {
          merged[key] = current[key];
        }
      }
      return merged;
    });
    setBaseline(flattened);
  }, [settings.data]);

  const changedKeys = useMemo(
    () => [...FIELD_OF_KEY.keys()].filter((key) => !sameValue(key, values[key], baseline[key])),
    [values, baseline],
  );
  const dirty = changedKeys.length > 0;

  // تحذير المتصفح قبل إغلاق الصفحة أو تحديثها والتغييرات غير محفوظة
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  /** التبويبات التي فيها خطأ تحقق — تُعلَّم في الشريط */
  const tabsWithErrors = useMemo(() => {
    const keys = new Set(Object.keys(errors));
    return new Set(
      FIELDS.filter(
        (field) => keysOf(field).some((key) => keys.has(key)) || keys.has(field.name),
      ).map((field) => field.tab),
    );
  }, [errors]);

  const online = useOnline();

  const save = useMutation({
    // لا طابور (D-0008): الوضع الافتراضي يعلّق الطلب بلا اتصال ويرسله وحده
    // عند عودته. هنا يُرسل فورًا أو يفشل بخطأ ظاهر، والتعديلات باقية للمحاولة
    networkMode: 'always',
    mutationFn: async () => {
      // المتغيّر وحده: حفظ تبويب لا يعيد كتابة حقول عدّلها شخص آخر في تبويب آخر
      const payloads: Record<'settings' | 'seo', Record<string, unknown>> = {
        settings: {},
        seo: {},
      };
      for (const key of changedKeys) {
        const field = FIELD_OF_KEY.get(key)!;
        payloads[field.endpoint === 'seo' ? 'seo' : 'settings'][key] = normalize(key, values[key]);
      }

      const targets = ENDPOINTS.filter((endpoint) => Object.keys(payloads[endpoint.key]).length);
      const results = await Promise.allSettled(
        targets.map((endpoint) => api.patch(endpoint.url, payloads[endpoint.key])),
      );
      return targets.map((endpoint, index) => ({
        endpoint,
        sent: payloads[endpoint.key],
        result: results[index],
      }));
    },
    onSuccess: (outcomes) => {
      const saved = outcomes.filter((outcome) => outcome.result.status === 'fulfilled');
      const failed = outcomes.filter((outcome) => outcome.result.status === 'rejected');

      if (saved.length) {
        // المحفوظ يصبح المرجع فورًا كي لا يبقى «غير محفوظ» حتى تعود إعادة الجلب
        setBaseline((current) => {
          const next = { ...current };
          for (const outcome of saved) Object.assign(next, outcome.sent);
          return next;
        });
        queryClient.invalidateQueries({ queryKey: ['site-settings'] });
        // اسم الموقع وشعاره في القائمة الجانبية من مفتاح مستقل
        queryClient.invalidateQueries({ queryKey: ['site-identity'] });
      }

      if (!failed.length) {
        setErrors({});
        toast.success('حُفظت الإعدادات');
        return;
      }

      const nextErrors: Record<string, string[]> = {};
      for (const outcome of failed) {
        const reason = (outcome.result as PromiseRejectedResult).reason;
        Object.assign(nextErrors, toApiError(reason).errors);
      }
      setErrors(nextErrors);

      // الانتقال إلى أول تبويب فيه خطأ: الخطأ في تبويب مخفي كان يبدو حفظًا صامتًا فاشلًا
      const firstTab = TABS.find((tab) =>
        FIELDS.some(
          (field) => field.tab === tab.key && keysOf(field).some((key) => key in nextErrors),
        ),
      );
      if (firstTab) setActiveTab(firstTab.key);

      const failedNames = failed.map((outcome) => outcome.endpoint.label).join(' و');
      const detail = toApiError((failed[0].result as PromiseRejectedResult).reason).detail;
      toast.error(
        saved.length
          ? `حُفظت ${saved.map((outcome) => outcome.endpoint.label).join(' و')} وتعذّر حفظ ${failedNames}: ${detail}`
          : `تعذّر حفظ ${failedNames}: ${detail}`,
      );
    },
  });

  function setValue(key: string, value: unknown) {
    setValues((current) => ({ ...current, [key]: value }));
  }

  const visibleFields = FIELDS.filter((field) => field.tab === activeTab);

  return (
    <div>
      <header className="mb-6">
        <h1 className="text-h2 font-semibold">إعدادات الموقع</h1>
        <p className="mt-1 text-sm text-muted">كل ما يظهر للزائر يُدار من هنا.</p>
      </header>

      <IndicatorTrack variant="underline" indicatorClassName="bg-primary" className="mb-6">
        <div role="tablist" className="flex flex-wrap gap-1 border-b border-border">
          {TABS.map((tab) => {
            const hasError = tabsWithErrors.has(tab.key);
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={activeTab === tab.key}
                data-active={activeTab === tab.key}
                onClick={() => setActiveTab(tab.key)}
                className={cn(
                  'relative z-10 inline-flex min-h-11 items-center gap-1.5 px-4 text-sm font-medium transition-colors',
                  activeTab === tab.key ? 'text-primary' : 'text-muted hover:text-foreground',
                )}
              >
                {tab.label}
                {hasError ? (
                  <>
                    <span className="size-2 rounded-full bg-danger" aria-hidden="true" />
                    <span className="sr-only">(فيه أخطاء)</span>
                  </>
                ) : null}
              </button>
            );
          })}
        </div>
      </IndicatorTrack>

      {settings.isLoading ? (
        <ListSkeleton />
      ) : (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            // يشمل Enter داخل الحقول: بلا اتصال لا حفظ ولا محاولة معلّقة
            if (dirty && online && !save.isPending) save.mutate();
          }}
          className="max-w-3xl"
        >
          <div className="grid gap-4 sm:grid-cols-2">
            {visibleFields.map((field) => (
              <div
                key={field.name}
                className={cn(
                  ['bilingual-textarea', 'media'].includes(field.type) ? 'sm:col-span-2' : '',
                )}
              >
                <ResourceField field={field} values={values} setValue={setValue} errors={errors} />
              </div>
            ))}
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-end gap-3">
            {/* سبب التعطيل ظاهر بجوار الزر (§8): الشريط العلوي قد يكون خارج الشاشة */}
            {!online && dirty ? (
              <p id="settings-offline" role="status" className="basis-full text-end text-sm text-pending">
                الحفظ يحتاج اتصالًا بالإنترنت. تعديلاتك باقية هنا؛ احفظها عند عودة الاتصال.
              </p>
            ) : null}
            <p className="text-sm text-muted" aria-live="polite">
              {dirty ? (
                <>
                  تغييرات غير محفوظة (<span className="num">{changedKeys.length}</span>)
                </>
              ) : (
                'لا تغييرات'
              )}
            </p>
            <button
              type="submit"
              disabled={save.isPending || !dirty || !online}
              aria-describedby={!online && dirty ? 'settings-offline' : undefined}
              className="inline-flex min-h-11 items-center gap-2 rounded bg-primary px-5 text-sm font-medium text-primary-foreground disabled:opacity-60"
            >
              {save.isPending ? (
                <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <Save className="size-4" aria-hidden="true" />
              )}
              حفظ الإعدادات
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
