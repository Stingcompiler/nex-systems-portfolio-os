/**
 * مسودة طلب المشروع بين الخطوات وعند تبديل اللغة (Design Reference §15.6).
 *
 * تبديل اللغة يعيد تركيب شجرة `[locale]` كلها، فتضيع حالة النموذج من
 * الذاكرة. المسودة تُحفظ في `sessionStorage`: خاصة بهذا التبويب وهذا
 * الزائر، تزول بإغلاق التبويب، ولا تدخل الرابط ولا السجلات ولا الخادم.
 *
 * تُحفظ القيم بمفاتيحها (`education`، `urgent`…) لا بتسمياتها، فتُترجم
 * التسميات عند العودة وما كتبه الزائر يبقى كما كتبه.
 *
 * هذا الملف بلا اعتماديات كي يُفحص بـ `node --test` مباشرة.
 */

export const REQUEST_DRAFT_KEY = 'request-draft:v1';

/** مسودة أقدم من هذا تُهمل: تبويب تُرك مفتوحًا ليوم لا يملأ طلبًا جديدًا بقديم. */
export const REQUEST_DRAFT_MAX_AGE_MS = 12 * 60 * 60 * 1000;

export const REQUIREMENT_KEYS = [
  'marketing_site',
  'dashboard',
  'members',
  'blog',
  'store',
  'pwa',
] as const;

export interface RequestDraftForm {
  project_type: string;
  sector: string;
  description: string;
  budget_range: string;
  timeline: string;
  requirements: Record<string, boolean>;
  name: string;
  email: string;
  phone: string;
  company: string;
}

export interface RequestDraft {
  form: RequestDraftForm;
  step: 1 | 2 | 3;
  /** الخدمة التي بدأ منها الطلب (`services:web-development`) أو فارغ للطلب العام */
  context: string;
  /** معرّف العضو صاحب المسودة، أو null لزائر غير مسجّل */
  owner: number | null;
  /** معرّف الإرسال نفسه يبقى مع المسودة: إعادة المحاولة بعد التبديل لا تكرّر الطلب */
  submissionId: string;
  savedAt: number;
}

type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const TEXT_FIELDS = [
  'project_type',
  'sector',
  'description',
  'budget_range',
  'timeline',
  'name',
  'email',
  'phone',
  'company',
] as const;

export function emptyRequestForm(): RequestDraftForm {
  return {
    project_type: '',
    sector: '',
    description: '',
    budget_range: '',
    timeline: '',
    requirements: Object.fromEntries(REQUIREMENT_KEYS.map((key) => [key, false])),
    name: '',
    email: '',
    phone: '',
    company: '',
  };
}

/** سياق الطلب من معاملات الرابط — يطابق ما يقرؤه النموذج (`service` و`kind`). */
export function requestContextFromSearch(search: string): string {
  const params = new URLSearchParams(search);
  const slug = params.get('service') ?? '';
  if (!/^[\w-]+$/.test(slug)) return '';
  const kind = params.get('kind') === 'solutions' ? 'solutions' : 'services';
  return `${kind}:${slug}`;
}

/** هل في النموذج ما يستحق الحفظ؟ نموذج فارغ لا يترك مسودة. */
export function isRequestFormEmpty(form: RequestDraftForm, ignore: Partial<RequestDraftForm> = {}) {
  const textEmpty = TEXT_FIELDS.every((key) => {
    const value = form[key].trim();
    // قيمة ملأها الحساب تلقائيًا (الاسم والبريد) ليست إدخالًا من الزائر
    return !value || value === (ignore[key] ?? '').trim();
  });
  return textEmpty && !Object.values(form.requirements).some(Boolean);
}

function sanitizeForm(raw: unknown): RequestDraftForm | null {
  if (!raw || typeof raw !== 'object') return null;
  const source = raw as Record<string, unknown>;
  const form = emptyRequestForm();
  for (const key of TEXT_FIELDS) {
    const value = source[key];
    if (typeof value === 'string') form[key] = value.slice(0, 10_000);
  }
  const requirements = source.requirements;
  if (requirements && typeof requirements === 'object') {
    for (const key of REQUIREMENT_KEYS) {
      form.requirements[key] = (requirements as Record<string, unknown>)[key] === true;
    }
  }
  return form;
}

/**
 * يقرأ المسودة إن كانت صالحة لهذا الطلب، وإلا null.
 * مسودة لخدمة أخرى أو قديمة أو تالفة لا تُعاد: طلب جديد يبدأ فارغًا.
 */
export function readRequestDraft(
  storage: StorageLike | null | undefined,
  { context, now = Date.now() }: { context: string; now?: number },
): RequestDraft | null {
  if (!storage) return null;
  let parsed: unknown;
  try {
    const raw = storage.getItem(REQUEST_DRAFT_KEY);
    if (!raw) return null;
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object') return null;
  const data = parsed as Record<string, unknown>;

  const form = sanitizeForm(data.form);
  if (!form) return null;
  if (data.context !== context) return null;
  const savedAt = typeof data.savedAt === 'number' ? data.savedAt : 0;
  if (now - savedAt > REQUEST_DRAFT_MAX_AGE_MS || savedAt > now + 60_000) return null;

  const step = data.step === 2 || data.step === 3 ? data.step : 1;
  return {
    form,
    step,
    context,
    owner: typeof data.owner === 'number' ? data.owner : null,
    submissionId: typeof data.submissionId === 'string' ? data.submissionId.slice(0, 64) : '',
    savedAt,
  };
}

export function writeRequestDraft(storage: StorageLike | null | undefined, draft: RequestDraft) {
  if (!storage) return;
  try {
    storage.setItem(REQUEST_DRAFT_KEY, JSON.stringify(draft));
  } catch {
    // تخزين ممتلئ أو محظور (وضع خاص): النموذج يعمل بلا مسودة
  }
}

export function clearRequestDraft(storage: StorageLike | null | undefined) {
  if (!storage) return;
  try {
    storage.removeItem(REQUEST_DRAFT_KEY);
  } catch {
    // لا شيء يُمسح
  }
}

/**
 * هل تُعاد مسودة محفوظة إلى من يفتح النموذج الآن؟
 *
 * مسودة كتبها عضو لا تظهر لغيره ولا بعد خروجه (جهاز مشترك). مسودة زائر
 * تبقى له إن سجّل دخوله في التبويب نفسه.
 */
export function draftBelongsTo(draftOwner: number | null, currentOwner: number | null): boolean {
  return draftOwner === null || draftOwner === currentOwner;
}

/** `sessionStorage` إن كان متاحًا — محظور في بعض أوضاع التصفح الخاص. */
export function requestDraftStorage(): StorageLike | null {
  try {
    return typeof window === 'undefined' ? null : window.sessionStorage;
  } catch {
    return null;
  }
}
