'use client';

import { LoaderCircle, Send } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';

import { buttonClass } from '@/components/ui/button-styles';
import { revealOnMount, SuccessBurst } from '@/components/ui/success-burst';
import { fieldClass } from '@/components/ui/field';
import { api, toApiError, type ApiErrorPayload } from '@/lib/api/client';
import { useOnline } from '@/lib/hooks/use-online';
import { Link } from '@/lib/i18n/navigation';
import type { Locale } from '@/lib/i18n/routing';
import { cn } from '@/lib/utils/cn';
import { describedBy, dropResolvedErrors } from '@/lib/utils/form-errors';
import { revealFirstInvalid } from '@/lib/utils/reveal-invalid';

type ErrorKey = 'message' | 'contact' | 'email';
type FieldErrors = Partial<Record<ErrorKey, string>>;

/**
 * نموذج التواصل العام، ويُعاد استخدامه لطلب عرض تجريبي من صفحة منتج:
 * `subject` يثبّت الموضوع ويخفي حقله فيصل الطلب إلى صندوق الرسائل مميَّزًا
 * باسم المنتج — بلا نوع جديد في اللوحة ولا نموذج ثانٍ يُصان.
 */
export function ContactForm({
  subject,
  help,
  messageLabel,
  messagePlaceholder,
  submitLabel,
}: {
  subject?: string;
  help?: string;
  messageLabel?: string;
  messagePlaceholder?: string;
  submitLabel?: string;
} = {}) {
  const t = useTranslations('contact');
  const tTrack = useTranslations('track');
  const locale = useLocale() as Locale;

  const [form, setForm] = useState({
    name: '',
    email: '',
    phone: '',
    subject: subject ?? '',
    message: '',
    website: '', // honeypot
  });
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState<{ reference_code?: string; tracking_token?: string } | null>(
    null,
  );
  const [error, setError] = useState<ApiErrorPayload | null>(null);
  const [errors, setErrors] = useState<FieldErrors>({});
  const online = useOnline();
  const formRef = useRef<HTMLFormElement>(null);
  const contactErrorId = useId();
  const offlineId = useId();
  // حارس متزامن: Enter مرتين قبل أن تتحدّث الحالة لا يرسل طلبين
  const inFlight = useRef(false);
  // عدّاد: كل زيادة تطلب إظهار أول خطأ بعد أن يُرسم
  const [revealRequest, setRevealRequest] = useState(0);

  useEffect(() => {
    if (revealRequest) revealFirstInvalid(formRef.current);
  }, [revealRequest]);
  const revealErrors = () => setRevealRequest((count) => count + 1);

  function set(key: keyof typeof form, value: string) {
    const nextForm = { ...form, [key]: value };
    setForm((current) => ({ ...current, [key]: value }));
    // الخطأ يبقى حتى يُستوفى شرطه ويختفي فور استيفائه (§15.3)
    const related: ErrorKey[] =
      key === 'message' ? ['message'] : key === 'email' || key === 'phone' ? ['contact', 'email'] : [];
    if (related.some((name) => errors[name])) {
      const stillFailing = validate(nextForm);
      setErrors((current) => dropResolvedErrors(current, stillFailing, related));
    }
  }

  /** الرسالة يجب أن تكون قابلة للرد: نصّ ووسيلة تواصل — القاعدة نفسها في الخادم. */
  function validate(values: typeof form = form) {
    const found: FieldErrors = {};
    // ترتيب المفاتيح ترتيب الحقول في الصفحة: التواصل ثم الرسالة
    if (!values.email.trim() && !values.phone.trim()) found.contact = t('errors.contact');
    if (values.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email.trim())) {
      found.email = t('errors.email');
    }
    if (!values.message.trim()) found.message = t('errors.message');
    return found;
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    // يشمل Enter داخل الحقول: بلا اتصال لا يُرسل شيء ولا يُصفّ للإرسال لاحقًا (D-0008)
    if (inFlight.current || !online) return;
    const found = validate();
    setErrors(found);
    if (Object.keys(found).length) {
      revealErrors();
      return;
    }

    inFlight.current = true;
    setSubmitting(true);
    setError(null);
    try {
      const { data } = await api.post<{ reference_code?: string; tracking_token?: string }>(
        '/contact-messages/submit/',
        { ...form, language: locale },
      );
      setSent(data ?? {});
    } catch (caught) {
      const payload = toApiError(caught);
      const server = payload.errors ?? {};
      setErrors({
        ...(server.message ? { message: t('errors.message') } : {}),
        ...(server.contact ? { contact: t('errors.contact') } : {}),
        ...(server.email ? { email: t('errors.email') } : {}),
      });
      setError(payload);
      revealErrors();
    } finally {
      inFlight.current = false;
      setSubmitting(false);
    }
  }

  if (sent) {
    return (
      <div ref={revealOnMount} className="rounded-lg border border-success/40 bg-success/5 p-6 text-center">
        <SuccessBurst className="mb-3" />
        <p className="font-medium">{t('sentTitle')}</p>
        <p className="mt-1 text-sm text-muted">{t('sentBody')}</p>
        {sent.reference_code ? (
          <p className="mt-4 inline-block rounded-lg bg-surface-hover px-4 py-2 text-sm">
            {tTrack('referenceLabel')}:{' '}
            <strong dir="ltr" className="num">{sent.reference_code}</strong>
          </p>
        ) : null}
        {sent.tracking_token ? (
          <div className="mt-4">
            <Link href={`/track/${sent.tracking_token}`} className={buttonClass('primary', 'sm')}>
              {tTrack('trackMessageLink')}
            </Link>
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <form ref={formRef} onSubmit={onSubmit} noValidate className="rounded-lg border border-border bg-surface p-6">
      <p className="mb-5 text-sm text-muted">{help ?? t('formHelp')}</p>

      {error && !Object.keys(error.errors ?? {}).length ? (
        <div
          role="alert"
          data-form-error
          className="mb-4 rounded border border-danger/40 bg-danger-soft p-3 text-sm"
        >
          {t('errors.network')}
        </div>
      ) : null}

      <input
        type="text"
        tabIndex={-1}
        autoComplete="off"
        value={form.website}
        onChange={(event) => set('website', event.target.value)}
        className="sr-only"
        aria-hidden="true"
      />

      {/* مجموعة واحدة: الخطأ المشترك وحقلاه يظهران معًا عند التمرير إلى الخطأ */}
      <div data-error-group>
      {errors.contact ? (
        <p
          id={contactErrorId}
          role="alert"
          className="mb-4 rounded border border-danger/40 bg-danger-soft p-3 text-sm text-danger"
        >
          {errors.contact}
        </p>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('nameField')} optional={t('optional')}>
          {(control) => (
            <input
              {...control}
              type="text"
              value={form.name}
              onChange={(event) => set('name', event.target.value)}
              className={fieldClass()}
            />
          )}
        </Field>
        <Field
          label={t('emailField')}
          error={errors.email}
          invalid={Boolean(errors.contact)}
          describedBy={errors.contact ? contactErrorId : undefined}
        >
          {(control) => (
            <input
              {...control}
              type="email"
              dir="ltr"
              value={form.email}
              onChange={(event) => set('email', event.target.value)}
              className={fieldClass({ className: 'text-start' })}
            />
          )}
        </Field>
        <Field
          label={t('phoneField')}
          invalid={Boolean(errors.contact)}
          describedBy={errors.contact ? contactErrorId : undefined}
        >
          {(control) => (
            <input
              {...control}
              type="tel"
              dir="ltr"
              value={form.phone}
              onChange={(event) => set('phone', event.target.value)}
              className={fieldClass({ className: 'text-start' })}
            />
          )}
        </Field>
        {subject === undefined ? (
          <Field label={t('subjectField')} optional={t('optional')}>
            {(control) => (
              <input
                {...control}
                type="text"
                value={form.subject}
                onChange={(event) => set('subject', event.target.value)}
                className={fieldClass()}
              />
            )}
          </Field>
        ) : null}
      </div>
      </div>

      <div className="mt-4">
        <Field required label={messageLabel ?? t('messageField')} error={errors.message}>
          {(control) => (
            <textarea
              {...control}
              rows={5}
              placeholder={messagePlaceholder}
              value={form.message}
              onChange={(event) => set('message', event.target.value)}
              className={fieldClass({ multiline: true })}
            />
          )}
        </Field>
      </div>

      <button
        type="submit"
        disabled={submitting || !online}
        aria-busy={submitting || undefined}
        aria-describedby={online ? undefined : offlineId}
        className={buttonClass('primary', 'md', 'mt-6')}
      >
        {submitting ? (
          <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
        ) : (
          <Send className="size-4 flip-rtl" aria-hidden="true" />
        )}
        {submitLabel ?? t('sendButton')}
      </button>
      {!online ? (
        <p id={offlineId} role="status" className="mt-3 text-sm text-pending">
          {t('offline')}
        </p>
      ) : null}
    </form>
  );
}

function Field({
  label,
  required,
  optional,
  error,
  invalid,
  describedBy: sharedDescription,
  children,
}: {
  label: string;
  required?: boolean;
  /** نص «اختياري» يُلحق بالتسمية */
  optional?: string;
  error?: string;
  /** تمييز الحقل دون رسالة خاصة (خطأ مشترك بين البريد والهاتف) */
  invalid?: boolean;
  /** معرّف رسالة مشتركة تصف هذا الحقل مع غيره */
  describedBy?: string;
  /** يستلم id وسمات الوصف والخطأ ليضعها على الحقل نفسه */
  children: (control: {
    id: string;
    required?: boolean;
    'aria-required'?: boolean;
    'aria-invalid'?: boolean;
    'aria-describedby'?: string;
  }) => ReactNode;
}) {
  const id = useId();
  const errorId = `${id}-error`;

  return (
    <div data-field>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium">
        {label}
        {required ? <span className="text-danger" aria-hidden="true"> *</span> : null}
        {optional ? <span className="font-normal text-muted"> ({optional})</span> : null}
      </label>
      <div
        className={cn(
          (error || invalid) && '[&_input]:border-danger [&_textarea]:border-danger',
        )}
      >
        {children({
          id,
          required,
          'aria-required': required || undefined,
          'aria-invalid': error || invalid ? true : undefined,
          'aria-describedby': describedBy(sharedDescription, error && errorId),
        })}
      </div>
      {error ? (
        <p id={errorId} className="mt-1 text-sm text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
