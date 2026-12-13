// فحوص انحدار لمنطق إصلاحات مراجعة الواجهة (2026-12-13) — بلا متصفح ولا مكتبات.
//   npm test          (Node ≥ 23.6 يقرأ ملفات ‎.ts‎ مباشرة)
// السلوك في المتصفح يفحصه scripts/check-ui-fixes.mjs.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  REQUEST_DRAFT_KEY,
  REQUEST_DRAFT_MAX_AGE_MS,
  clearRequestDraft,
  draftBelongsTo,
  emptyRequestForm,
  isRequestFormEmpty,
  readRequestDraft,
  requestContextFromSearch,
  writeRequestDraft,
} from '../src/features/request/request-draft.ts';
import { localeSwitchHref } from '../src/lib/i18n/locale-href.ts';
import { describedBy, dropResolvedErrors } from '../src/lib/utils/form-errors.ts';
import { scrollDeltaToReveal } from '../src/lib/utils/reveal-invalid.ts';

function memoryStorage() {
  const map = new Map();
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: (key) => map.delete(key),
    map,
  };
}

const draft = (overrides = {}) => ({
  form: { ...emptyRequestForm(), description: 'نظام لتسجيل الطلاب والرسوم', sector: 'education' },
  step: 2,
  context: 'services:web-development',
  owner: null,
  submissionId: 'abc-123',
  savedAt: 1_000_000,
  ...overrides,
});

test('تبديل اللغة يحفظ المعاملات المكرَّرة والمقطع كما هي', () => {
  assert.equal(localeSwitchHref('/projects', '?sector=education', ''), '/projects?sector=education');
  assert.equal(
    localeSwitchHref('/projects', '?tag=a&tag=b&sector=education', '#grid'),
    '/projects?tag=a&tag=b&sector=education#grid',
  );
  assert.equal(
    localeSwitchHref('/request-quote', '?service=school-system&kind=solutions'),
    '/request-quote?service=school-system&kind=solutions',
  );
  assert.equal(localeSwitchHref('/projects/eust-academic-platform', '', '#results'), '/projects/eust-academic-platform#results');
  assert.equal(localeSwitchHref('/blog', '?', '#'), '/blog');
  // ما كتبه الزائر لا يُعاد ترميزه
  assert.equal(localeSwitchHref('/blog', '?q=%D8%AA%D8%B9%D9%84%D9%8A%D9%85'), '/blog?q=%D8%AA%D8%B9%D9%84%D9%8A%D9%85');
});

test('سياق الطلب من الرابط: الخدمة ونوعها، ولا شيء لقيمة غير صالحة', () => {
  assert.equal(requestContextFromSearch('?service=web-development'), 'services:web-development');
  assert.equal(requestContextFromSearch('?service=schools&kind=solutions'), 'solutions:schools');
  assert.equal(requestContextFromSearch('?service=schools&kind=other'), 'services:schools');
  assert.equal(requestContextFromSearch(''), '');
  assert.equal(requestContextFromSearch('?service=../etc'), '');
});

test('المسودة تعود بقيمها وخطوتها في السياق نفسه', () => {
  const storage = memoryStorage();
  writeRequestDraft(storage, draft());
  const read = readRequestDraft(storage, { context: 'services:web-development', now: 1_000_500 });
  assert.equal(read.step, 2);
  assert.equal(read.form.description, 'نظام لتسجيل الطلاب والرسوم');
  assert.equal(read.form.sector, 'education');
  assert.equal(read.submissionId, 'abc-123');
});

test('لا قيم قديمة في طلب جديد: سياق آخر أو مسودة قديمة أو تالفة', () => {
  const storage = memoryStorage();
  writeRequestDraft(storage, draft());
  assert.equal(readRequestDraft(storage, { context: '', now: 1_000_500 }), null);
  assert.equal(readRequestDraft(storage, { context: 'solutions:web-development', now: 1_000_500 }), null);
  assert.equal(
    readRequestDraft(storage, {
      context: 'services:web-development',
      now: 1_000_000 + REQUEST_DRAFT_MAX_AGE_MS + 1,
    }),
    null,
  );
  storage.setItem(REQUEST_DRAFT_KEY, '{not json');
  assert.equal(readRequestDraft(storage, { context: 'services:web-development', now: 1_000_500 }), null);
  assert.equal(readRequestDraft(null, { context: '' }), null);
});

test('المسودة تُنظَّف عند القراءة: مفاتيح مجهولة وأنواع خاطئة لا تدخل النموذج', () => {
  const storage = memoryStorage();
  storage.setItem(
    REQUEST_DRAFT_KEY,
    JSON.stringify({
      form: { description: 42, email: 'a@b.co', website: 'spam', requirements: { blog: true, evil: true, pwa: 'yes' } },
      step: 9,
      context: '',
      owner: '7',
      savedAt: 1_000_000,
    }),
  );
  const read = readRequestDraft(storage, { context: '', now: 1_000_500 });
  assert.equal(read.step, 1);
  assert.equal(read.owner, null);
  assert.equal(read.form.description, '');
  assert.equal(read.form.email, 'a@b.co');
  assert.equal('website' in read.form, false);
  assert.deepEqual(read.form.requirements, { ...emptyRequestForm().requirements, blog: true });
});

test('المسح بعد الإرسال أو البداية الجديدة لا يترك شيئًا', () => {
  const storage = memoryStorage();
  writeRequestDraft(storage, draft());
  clearRequestDraft(storage);
  assert.equal(storage.map.size, 0);
});

test('مسودة عضو لا تعود لغيره ولا بعد خروجه؛ مسودة زائر تبقى له بعد الدخول', () => {
  assert.equal(draftBelongsTo(7, 7), true);
  assert.equal(draftBelongsTo(7, null), false);
  assert.equal(draftBelongsTo(7, 8), false);
  assert.equal(draftBelongsTo(null, null), true);
  assert.equal(draftBelongsTo(null, 8), true);
});

test('نموذج لم يكتب فيه الزائر شيئًا لا يترك مسودة', () => {
  const form = emptyRequestForm();
  assert.equal(isRequestFormEmpty(form), true);
  // الاسم والبريد اللذان ملأهما الحساب ليسا إدخالًا
  const prefilled = { ...form, name: 'منى', email: 'mona@example.com' };
  assert.equal(isRequestFormEmpty(prefilled), false);
  assert.equal(isRequestFormEmpty(prefilled, { name: 'منى', email: 'mona@example.com' }), true);
  assert.equal(isRequestFormEmpty({ ...form, requirements: { ...form.requirements, blog: true } }), false);
  assert.equal(isRequestFormEmpty({ ...form, description: '  ' }), true);
});

test('الخطأ يبقى حتى يُصحَّح، ولا يُمسح خطأ حقل آخر', () => {
  const shown = { description: 'قصير', contact: 'أضف وسيلة', email: 'بريد خاطئ' };
  // ما زال قصيرًا: يبقى (ونفس الكائن، فلا إعادة رسم)
  assert.equal(dropResolvedErrors(shown, { description: 'قصير' }, ['description']), shown);
  // صُحّح الوصف: يُمسح وحده
  assert.deepEqual(dropResolvedErrors(shown, {}, ['description']), {
    contact: 'أضف وسيلة',
    email: 'بريد خاطئ',
  });
  // كُتب بريد بصيغة خاطئة: خطأ الوسيلة يزول وخطأ الصيغة يبقى
  assert.deepEqual(dropResolvedErrors(shown, { email: 'بريد خاطئ' }, ['contact', 'email']), {
    description: 'قصير',
    email: 'بريد خاطئ',
  });
  // لا يُضاف خطأ جديد أثناء الكتابة
  assert.deepEqual(dropResolvedErrors({}, { email: 'بريد خاطئ' }, ['contact', 'email']), {});
});

test('aria-describedby يجمع الخطأ المشترك وخطأ الحقل', () => {
  assert.equal(describedBy('shared', 'own'), 'shared own');
  assert.equal(describedBy(undefined, false, 'own'), 'own');
  assert.equal(describedBy(undefined, ''), undefined);
});

test('التمرير إلى الخطأ: تحت الترويسة، ولا تمرير إن كان الحقل ظاهرًا كله', () => {
  // 390×700 بترويسة 64: حقل يبدأ 73px فوق الشاشة يُنزَّل تحت الترويسة بهامش 16
  assert.equal(scrollDeltaToReveal({ top: -73, bottom: 120 }, 700, 64), -153);
  // تحت الترويسة لكن مغطى بها جزئيًا
  assert.equal(scrollDeltaToReveal({ top: 40, bottom: 240 }, 700, 64), -40);
  // ظاهر كله
  assert.equal(scrollDeltaToReveal({ top: 120, bottom: 400 }, 700, 64), 0);
  // أسفل الشاشة: يُرفع أعلاه إلى تحت الترويسة
  assert.equal(scrollDeltaToReveal({ top: 650, bottom: 900 }, 700, 64), 570);
});
