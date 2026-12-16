'use client';

import { LoaderCircle } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useRef, useState, type FormEvent } from 'react';

import { buttonClass } from '@/components/ui/button-styles';
import { fieldClass } from '@/components/ui/field';
import { useMember } from '@/contexts/MemberContext';
import { useCreateComment } from '@/features/comments/comments-api';
import { fieldError, toApiError, type ApiErrorPayload } from '@/lib/api/client';

export function CommentForm({
  postId,
  postSlug,
  parentId,
  onDone,
  compact = false,
}: {
  postId: number;
  postSlug: string;
  parentId?: number;
  onDone?: () => void;
  compact?: boolean;
}) {
  const t = useTranslations('comments');
  const { member } = useMember();
  const create = useCreateComment(postSlug);

  const [content, setContent] = useState('');
  const [guestName, setGuestName] = useState('');
  const [guestEmail, setGuestEmail] = useState('');
  const [website, setWebsite] = useState(''); // honeypot
  const [error, setError] = useState<ApiErrorPayload | null>(null);
  const [done, setDone] = useState(false);
  // زمن فتح النموذج — يقيس المرشّح الزمني ضد الإرسال الآلي
  const openedAt = useRef(Date.now());

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    try {
      await create.mutateAsync({
        post: postId,
        parent: parentId ?? null,
        content,
        guest_name: member ? undefined : guestName,
        guest_email: member ? undefined : guestEmail,
        website,
        elapsed_seconds: (Date.now() - openedAt.current) / 1000,
      });
      setDone(true);
      setContent('');
      onDone?.();
    } catch (caught) {
      setError(toApiError(caught));
    }
  }

  if (done) {
    return (
      <div className="rounded-lg border border-success/40 bg-success/5 p-4 text-sm">
        {t('pendingReview')}
      </div>
    );
  }

  const key = parentId ?? 'root';
  // الحقول الظاهرة في النموذج: أخطاء غيرها (non_field_errors، post، parent…)
  // لا مكان لها تحت حقل، فتظهر في الشريط العام بدل أن يُرفض التعليق بصمت
  const shownFields = member ? ['content'] : ['guest_name', 'guest_email', 'content'];
  const hiddenErrors = error
    ? Object.entries(error.errors)
        .filter(([field]) => !shownFields.includes(field))
        .flatMap(([, messages]) => messages)
    : [];
  const showBanner =
    error !== null && (!Object.keys(error.errors).length || hiddenErrors.length > 0);
  const nameError = error ? fieldError(error, 'guest_name') : undefined;
  const emailError = error ? fieldError(error, 'guest_email') : undefined;
  const contentError = error ? fieldError(error, 'content') : undefined;

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-3">
      {showBanner && error ? (
        <div role="alert" className="rounded border border-danger/40 bg-danger-soft p-3 text-sm">
          {error.detail}
          {hiddenErrors.length ? (
            <ul className="mt-1 list-disc ps-5">
              {hiddenErrors.map((message) => (
                <li key={message}>{message}</li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}

      {/* honeypot */}
      <input
        type="text"
        tabIndex={-1}
        autoComplete="off"
        value={website}
        onChange={(event) => setWebsite(event.target.value)}
        className="sr-only"
        aria-hidden="true"
      />

      {!member ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor={`cn-${key}`} className="mb-1 block text-sm">
              {t('name')}
            </label>
            <input
              id={`cn-${key}`}
              type="text"
              value={guestName}
              onChange={(event) => setGuestName(event.target.value)}
              aria-invalid={nameError ? true : undefined}
              aria-describedby={nameError ? `cn-${key}-error` : undefined}
              className={fieldClass()}
            />
            {nameError ? (
              <p id={`cn-${key}-error`} className="mt-1 text-xs text-danger">
                {nameError}
              </p>
            ) : null}
          </div>
          <div>
            <label htmlFor={`ce-${key}`} className="mb-1 block text-sm">
              {t('email')}
            </label>
            <input
              id={`ce-${key}`}
              type="email"
              dir="ltr"
              value={guestEmail}
              onChange={(event) => setGuestEmail(event.target.value)}
              aria-invalid={emailError ? true : undefined}
              aria-describedby={emailError ? `ce-${key}-error` : undefined}
              className={fieldClass({ className: 'text-start' })}
            />
            {emailError ? (
              <p id={`ce-${key}-error`} className="mt-1 text-xs text-danger">
                {emailError}
              </p>
            ) : null}
          </div>
        </div>
      ) : null}

      <div>
        {!compact ? (
          <label htmlFor={`cc-${key}`} className="mb-1 block text-sm">
            {t('yourComment')}
          </label>
        ) : null}
        <textarea
          id={`cc-${key}`}
          rows={compact ? 2 : 3}
          value={content}
          onChange={(event) => setContent(event.target.value)}
          placeholder={t('placeholder')}
          // نموذج الرد المضغوط بلا تسمية ظاهرة — العنصر النائب ليس اسمًا متاحًا
          aria-label={compact ? t('yourComment') : undefined}
          aria-invalid={contentError ? true : undefined}
          aria-describedby={contentError ? `cc-${key}-error` : undefined}
          className={fieldClass({ multiline: true, className: 'min-h-20' })}
        />
        {contentError ? (
          <p id={`cc-${key}-error`} className="mt-1 text-xs text-danger">
            {contentError}
          </p>
        ) : null}
      </div>

      <div className="flex items-center gap-2">
        <button
          type="submit"
          disabled={create.isPending}
          className={buttonClass('primary')}
        >
          {create.isPending ? (
            <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
          ) : null}
          {parentId ? t('reply') : t('submit')}
        </button>
        {onDone && parentId ? (
          <button
            type="button"
            onClick={onDone}
            className="min-h-11 px-3 text-sm text-muted hover:text-foreground"
          >
            {t('cancel')}
          </button>
        ) : null}
      </div>
    </form>
  );
}
