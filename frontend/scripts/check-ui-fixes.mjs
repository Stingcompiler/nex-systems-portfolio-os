// فحوص انحدار في المتصفح لإصلاحات مراجعة الواجهة (2026-12-13).
//
//   BASE_URL=http://localhost:3011 node scripts/check-ui-fixes.mjs [قسم،قسم…]
//
// يحتاج الخادمين يعملان محليًا على قاعدة بيانات معزولة، وGoogle Chrome (CHROME).
//   SHOTS_EMAIL / SHOTS_PASSWORD  حساب تجريبي محلي لشاشات اللوحة؛ بدونه تُتخطّى
//   AXE_PATH                      مسار axe.min.js إن وُجد على الجهاز؛ بدونه يُتخطّى فحص axe
//   SHOTS_DIR                     مجلد اللقطات (الافتراضي shots/ui-fixes)
//
// كل إرسال (طلب، رسالة، حفظ إعدادات) يُعترض في المتصفح ويُجاب محليًا: لا يصل
// الخادم طلب كتابة واحد. ينتهي بالفشل إن فشل فحص.
import { readFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { launch, sleep } from './lib/cdp.mjs';

const BASE = process.env.BASE_URL ?? 'http://localhost:3011';
const EMAIL = process.env.SHOTS_EMAIL;
const PASSWORD = process.env.SHOTS_PASSWORD;
const AXE_PATH = process.env.AXE_PATH;
const OUT = process.env.SHOTS_DIR ?? join('shots', 'ui-fixes');
const ONLY = process.argv[2]?.split(',');
mkdirSync(OUT, { recursive: true });

const MSG = {
  ar: JSON.parse(readFileSync('src/messages/ar.json', 'utf8')),
  en: JSON.parse(readFileSync('src/messages/en.json', 'utf8')),
};
const SERVICE = process.env.CHECK_SERVICE ?? 'web-development';
const SOLUTION = process.env.CHECK_SOLUTION ?? 'school-management-system';

// أدوات داخل الصفحة — تُحقن قبل كل مستند
const HELPERS = `window.__h = {
  vis: (e) => !!e && e.getClientRects().length > 0,
  q: (sel, root) => Array.from((root || document).querySelectorAll(sel)).find((e) => e.getClientRects().length > 0),
  all: (sel, root) => Array.from((root || document).querySelectorAll(sel)).filter((e) => e.getClientRects().length > 0),
  byText: (sel, text) => Array.from(document.querySelectorAll(sel)).find((e) => e.getClientRects().length > 0 && e.textContent.trim() === text),
  rect: (e) => { const r = e.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width, height: r.height }; },
  headerBottom: () => { const h = document.querySelector('header'); if (!h) return 0; const r = h.getBoundingClientRect(); return r.bottom > 0 ? r.bottom : 0; },
  setValue: (e, value) => { const proto = e instanceof HTMLSelectElement ? HTMLSelectElement.prototype : e instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(proto, 'value').set.call(e, value); e.dispatchEvent(new Event(e instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true })); },
  overflowX: () => document.documentElement.scrollWidth > window.innerWidth + 1,
  lum: (c) => { const m = c.match(/[\\d.]+/g).map(Number); const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(m[0]) + 0.7152 * f(m[1]) + 0.0722 * f(m[2]); },
  contrast: (a, b) => { const x = window.__h.lum(a), y = window.__h.lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); },
  overlap: (a, b) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5,
};`;

const results = [];
let section = '';
function check(name, ok, detail = '') {
  results.push({ section, name, ok: Boolean(ok), detail: String(detail) });
  console.log(`${ok ? '✓' : '✗'} [${section}] ${name}${detail ? ` — ${detail}` : ''}`);
}
function note(name, detail) {
  results.push({ section, name, ok: null, detail: String(detail) });
  console.log(`· [${section}] ${name} — ${detail}`);
}

const browser = await launch();

async function freshPage() {
  const page = await browser.newPage();
  await page.s('Page.addScriptToEvaluateOnNewDocument', { source: HELPERS });
  await page.media('light', true);
  return page;
}
const waitFor = async (page, expression, timeout = 6000) => {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    if (await page.ev(expression).catch(() => false)) return true;
    await sleep(120);
  }
  return false;
};
const clickText = (page, text, sel = 'button') =>
  page.click(`js:window.__h.byText(${JSON.stringify(sel)}, ${JSON.stringify(text)})`);
const switchTo = async (page, target) => {
  await page.click(`button[lang="${target}"]`);
  await waitFor(page, `location.pathname.startsWith('/${target}')`);
  await sleep(900);
};
const stepNow = (page) =>
  page.ev(`Number(document.querySelector('[aria-current="step"]')?.textContent.trim() || 0)`);
const draftRaw = (page) => page.ev(`sessionStorage.getItem('request-draft:v1')`);

// ------------------------------------------------------------------ الدخول
let cookieLines = [];
if (EMAIL && PASSWORD) {
  const response = await fetch(`${BASE}/api/v1/auth/login/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
  });
  if (response.status === 200) cookieLines = response.headers.getSetCookie();
  console.log('login:', cookieLines.length ? 'ok' : `failed (${response.status})`);
}
const loggedIn = cookieLines.length > 0;
const cookieHeader = cookieLines.map((line) => line.split(';')[0]).join('; ');
async function dashPage(width, height = 900) {
  const page = await freshPage();
  await page.setCookies(BASE, cookieLines);
  await page.viewport(width, height, { mobile: false });
  return page;
}

// ============================================================ 1أ — اللغة
const SECTIONS = {};

SECTIONS.locale = async () => {
  const page = await freshPage();
  await page.viewport(1440, 900);
  await page.goto(`${BASE}/ar/projects?sector=education&x=1&x=2#grid`);
  const activeChip = () =>
    page.ev(`(() => { const a = document.querySelector('a.rounded-full[data-active="true"]'); return a ? { text: a.textContent.trim(), href: a.getAttribute('href'), current: a.getAttribute('aria-current') } : null; })()`);
  const before = await activeChip();
  await switchTo(page, 'en');
  let loc = await page.ev(`({ p: location.pathname, s: location.search, h: location.hash })`);
  check('ar→en يحفظ المسار والمعاملات المكرَّرة والمقطع', loc.p === '/en/projects' && loc.s === '?sector=education&x=1&x=2' && loc.h === '#grid', JSON.stringify(loc));
  let chip = await activeChip();
  check('المرشّح «التعليم» ما زال محددًا بالإنجليزية', chip?.href?.includes('sector=education') && chip.current === 'page' && chip.text !== MSG.en.common.all, JSON.stringify(chip));
  await page.shot(join(OUT, 'locale-projects-en-filter-kept.png'));
  await switchTo(page, 'ar');
  loc = await page.ev(`({ p: location.pathname, s: location.search, h: location.hash })`);
  chip = await activeChip();
  check('en→ar يعيد المرشّح نفسه', loc.p === '/ar/projects' && loc.s === '?sector=education&x=1&x=2' && loc.h === '#grid' && chip?.text === before?.text, `${JSON.stringify(loc)} ${chip?.text}`);

  await page.goto(`${BASE}/ar/projects/eust-academic-platform?ref=a&ref=b#details`);
  await switchTo(page, 'en');
  loc = await page.ev(`location.pathname + location.search + location.hash`);
  check('المسار الديناميكي يبقى', loc === '/en/projects/eust-academic-platform?ref=a&ref=b#details', loc);
  check('بلا أخطاء في الطرفية', page.errors.length === 0, page.errors.join(' | ').slice(0, 300));
  await page.close();
};

// ============================================================ 1ب — المسودة
SECTIONS.draft = async () => {
  const page = await freshPage();
  await page.viewport(1440, 900);
  const R = { ar: MSG.ar.requestForm, en: MSG.en.requestForm };
  const DESC = 'نحتاج نظامًا لتسجيل الطلاب ومتابعة الرسوم Fees 2026';
  const submits = [];
  await page.route(
    (url, method) => method === 'POST' && url.includes('/project-requests/submit'),
    (request) => { submits.push(JSON.parse(request.postData || '{}')); return { status: 201, body: { reference_code: 'TEST-0001' } }; },
  );

  await page.goto(`${BASE}/ar/request-quote?service=${SERVICE}`);
  const serviceTitle = () => page.ev(`document.querySelector('p strong')?.textContent.trim() ?? ''`);
  await waitFor(page, `!!document.querySelector('p strong')`);
  const titleAr = await serviceTitle();
  check('سياق الخدمة يظهر من الرابط', titleAr.length > 0, titleAr);

  await page.click('textarea');
  await page.type(DESC);
  await page.click(`js:window.__h.all('fieldset button[aria-pressed]')[0]`);
  await clickText(page, R.ar.next);
  await waitFor(page, `document.querySelector('[aria-current="step"]')?.textContent.trim() === '2'`);
  await page.ev(`window.__h.setValue(window.__h.q('select'), 'education')`);
  await page.click(`js:window.__h.q('details summary')`);
  await page.click(`js:window.__h.q('details input[type=checkbox]')`);
  await page.click(`js:window.__h.all('fieldset button[aria-pressed]')[1]`);
  await sleep(200);
  const snap = () => page.ev(`({
    step: Number(document.querySelector('[aria-current="step"]')?.textContent.trim() || 0),
    sector: window.__h.q('select')?.value,
    pressed: window.__h.all('fieldset button[aria-pressed]').map((b, i) => b.getAttribute('aria-pressed') === 'true' ? i : -1).filter((i) => i >= 0),
    checked: Array.from(document.querySelectorAll('details input[type=checkbox]')).filter((c) => c.checked).length,
  })`);
  const beforeSwitch = await snap();
  await page.shot(join(OUT, 'draft-ar-step2-before-switch.png'));

  await switchTo(page, 'en');
  let loc = await page.ev(`location.pathname + location.search`);
  check('ar→en يحفظ ?service=', loc === `/en/request-quote?service=${SERVICE}`, loc);
  let after = await snap();
  check('الخطوة الثانية واختياراتها باقية بعد التبديل', JSON.stringify(after) === JSON.stringify(beforeSwitch) && after.step === 2 && after.sector === 'education' && after.checked === 1 && after.pressed.length === 1, `${JSON.stringify(beforeSwitch)} → ${JSON.stringify(after)}`);
  check('تسميات الخطوة تُرجمت', await page.ev(`!!window.__h.byText('button', ${JSON.stringify(R.en.next)})`));
  await page.shot(join(OUT, 'draft-en-step2-after-switch.png'));
  await clickText(page, R.en.back);
  await sleep(300);
  const step1 = await page.ev(`({ desc: window.__h.q('textarea')?.value, pressed: window.__h.all('fieldset button[aria-pressed]').findIndex((b) => b.getAttribute('aria-pressed') === 'true'), service: document.querySelector('p strong')?.textContent.trim() ?? '' })`);
  check('الوصف كما كُتب ونوع المشروع محدد', step1.desc === DESC && step1.pressed === 0, JSON.stringify(step1));
  check('اسم الخدمة ظاهر بالإنجليزية', step1.service.length > 0, `${titleAr} → ${step1.service}`);

  // الخطوة الثالثة ببيانات تواصل، ثم العودة إلى العربية
  await clickText(page, R.en.next);
  await sleep(250);
  await clickText(page, R.en.next);
  await waitFor(page, `document.querySelector('[aria-current="step"]')?.textContent.trim() === '3'`);
  await page.click('input[type=email]');
  await page.type('visitor@example.test');
  await page.click('input[type=tel]');
  await page.type('0912345678');
  await switchTo(page, 'ar');
  const step3 = await page.ev(`({ step: Number(document.querySelector('[aria-current="step"]')?.textContent.trim() || 0), email: window.__h.q('input[type=email]')?.value, phone: window.__h.q('input[type=tel]')?.value, url: location.href })`);
  check('en→ar في الخطوة الثالثة يحفظ الخطوة والقيم', step3.step === 3 && step3.email === 'visitor@example.test' && step3.phone === '0912345678', JSON.stringify(step3));
  check('لا بيانات شخصية في الرابط', !/visitor|example\.test|0912345678/.test(step3.url), step3.url);
  const stores = await page.ev(`({ session: !!sessionStorage.getItem('request-draft:v1'), local: JSON.stringify(Object.entries(localStorage)), cookie: document.cookie })`);
  check('المسودة في sessionStorage وحده (هذا التبويب)', stores.session && !/visitor@example/.test(stores.local) && !/visitor@example/.test(stores.cookie));
  check('لا طلب شبكة يحمل المسودة قبل الإرسال', submits.length === 0 && !page.requests.some((r) => /visitor|0912345678/.test(r.url)));

  // رابط حل قطاعي: سياق آخر ← طلب جديد فارغ
  await page.goto(`${BASE}/ar/request-quote?service=${SOLUTION}&kind=solutions`);
  await waitFor(page, `!!document.querySelector('p strong')`);
  let fresh = await page.ev(`({ step: Number(document.querySelector('[aria-current="step"]')?.textContent.trim() || 0), desc: window.__h.q('textarea')?.value })`);
  check('خدمة أخرى تبدأ بنموذج فارغ (لا قيم قديمة)', fresh.step === 1 && fresh.desc === '', JSON.stringify(fresh));
  await page.click('textarea');
  await page.type(DESC);
  await clickText(page, R.ar.next);
  await sleep(300);
  await switchTo(page, 'en');
  loc = await page.ev(`location.pathname + location.search`);
  after = await snap();
  check('رابط الحل: ar→en يحفظ kind=solutions والخطوة', loc === `/en/request-quote?service=${SOLUTION}&kind=solutions` && after.step === 2, `${loc} step=${after.step}`);
  await switchTo(page, 'ar');
  await clickText(page, R.ar.back);
  await sleep(250);
  check('رابط الحل: en→ar يحفظ الوصف واسم الحل', (await page.ev(`window.__h.q('textarea')?.value`)) === DESC && (await serviceTitle()).length > 0);

  await page.goto(`${BASE}/ar/request-quote`);
  fresh = await page.ev(`({ step: Number(document.querySelector('[aria-current="step"]')?.textContent.trim() || 0), desc: window.__h.q('textarea')?.value })`);
  check('طلب عام جديد فارغ', fresh.step === 1 && fresh.desc === '', JSON.stringify(fresh));

  // إعادة التحميل تعيد المسودة، والبداية الجديدة الصريحة تمسحها
  await page.goto(`${BASE}/ar/request-quote?service=${SOLUTION}&kind=solutions`);
  check('إعادة التحميل تعيد المسودة', (await page.ev(`window.__h.q('textarea')?.value`)) === DESC);
  await clickText(page, R.ar.startOver);
  await sleep(150);
  await clickText(page, R.ar.startOverCancel);
  await sleep(150);
  check('إلغاء المسح يبقي ما كُتب', (await page.ev(`window.__h.q('textarea')?.value`)) === DESC);
  await clickText(page, R.ar.startOver);
  await sleep(150);
  await page.shot(join(OUT, 'draft-reset-confirm.png'));
  await clickText(page, R.ar.startOverYes);
  await sleep(300);
  check('البداية الجديدة تمسح النموذج والمسودة', (await page.ev(`window.__h.q('textarea')?.value`)) === '' && (await draftRaw(page)) === null);

  // إرسال ناجح (معترَض) يمسح المسودة
  await page.click('textarea');
  await page.type(DESC);
  await clickText(page, R.ar.next);
  await sleep(250);
  await clickText(page, R.ar.next);
  await sleep(250);
  await page.click('input[type=email]');
  await page.type('visitor@example.test');
  check('مسودة محفوظة قبل الإرسال', (await draftRaw(page)) !== null);
  await clickText(page, R.ar.submit);
  await waitFor(page, `document.body.textContent.includes('TEST-0001')`);
  check('الإرسال الناجح يمسح المسودة', (await draftRaw(page)) === null && submits.length === 1, `submits=${submits.length}`);
  check('الإرسال يحمل الخدمة واللغة ووصف الزائر كما هو', submits[0]?.service === SOLUTION && submits[0]?.preferred_language === 'ar' && submits[0]?.description === DESC, JSON.stringify(submits[0] ?? {}).slice(0, 200));
  await page.goto(`${BASE}/ar/request-quote?service=${SOLUTION}&kind=solutions`);
  check('طلب تالٍ بعد الإرسال فارغ', (await page.ev(`window.__h.q('textarea')?.value`)) === '');
  check('بلا أخطاء في الطرفية', page.errors.length === 0, page.errors.join(' | ').slice(0, 300));
  await page.close();
};

// ============================================================ 2 — الأخطاء
SECTIONS.validation = async () => {
  const cases = [
    { h: 700, lang: 'ar', mode: 'tap', reduced: true },
    { h: 844, lang: 'ar', mode: 'tap', reduced: false },
    { h: 700, lang: 'en', mode: 'key', reduced: false },
    { h: 844, lang: 'en', mode: 'tap', reduced: true },
    { h: 844, lang: 'ar', mode: 'key', reduced: true },
  ];
  for (const c of cases) {
    const page = await freshPage();
    await page.viewport(390, c.h);
    await page.media('light', c.reduced);
    const R = MSG[c.lang].requestForm;
    const tag = `طلب ${c.lang} 390×${c.h} ${c.mode === 'tap' ? 'لمس' : 'لوحة مفاتيح'}${c.reduced ? '' : ' بحركة'}`;
    await page.goto(`${BASE}/${c.lang}/request-quote`);
    const nextBtn = `js:window.__h.byText('button', ${JSON.stringify(R.next)})`;
    await page.ev(`window.__h.byText('button', ${JSON.stringify(R.next)}).scrollIntoView({ block: 'center', behavior: 'instant' })`);
    await sleep(200);
    if (c.mode === 'tap') await page.tap(nextBtn);
    else {
      await page.ev(`window.__h.byText('button', ${JSON.stringify(R.next)}).focus()`);
      await page.key('Enter');
    }
    await sleep(c.reduced ? 350 : 1100);
    const state = await page.ev(`(() => {
      const a = document.activeElement;
      const field = a.closest('[data-field]');
      const ids = (a.getAttribute('aria-describedby') || '').split(' ').filter(Boolean);
      const error = ids.map((id) => document.getElementById(id)).find((e) => e && e.classList.contains('text-danger'));
      const label = field?.querySelector('label');
      return {
        tag: a.tagName, invalid: a.getAttribute('aria-invalid'), step: Number(document.querySelector('[aria-current="step"]')?.textContent.trim() || 0),
        error: error?.textContent.trim() ?? null, header: window.__h.headerBottom(), vh: window.innerHeight,
        label: label ? window.__h.rect(label) : null, field: field ? window.__h.rect(field) : null, err: error ? window.__h.rect(error) : null,
      };
    })()`);
    check(`${tag}: التركيز على حقل الوصف وهو aria-invalid`, state.tag === 'TEXTAREA' && state.invalid === 'true' && state.step === 1, `${state.tag} invalid=${state.invalid}`);
    check(`${tag}: الخطأ مرتبط بالحقل بـ aria-describedby`, state.error === R.errors.description, state.error);
    check(`${tag}: التسمية والحقل والخطأ ظاهرة تحت الترويسة`, state.label && state.err && state.label.top >= state.header - 0.5 && state.err.bottom <= state.vh + 0.5 && state.field.top >= state.header - 0.5, `label.top=${state.label?.top.toFixed(0)} header=${state.header.toFixed(0)} err.bottom=${state.err?.bottom.toFixed(0)} vh=${state.vh}`);
    if (c === cases[0] || c === cases[1]) await page.shot(join(OUT, `validation-quote-${c.lang}-390x${c.h}.png`));

    await page.type('قصير');
    const still = await page.ev(`({ invalid: document.activeElement.getAttribute('aria-invalid'), value: document.activeElement.value, shown: !!document.querySelector('[data-field] p.text-danger') })`);
    check(`${tag}: الخطأ يبقى حتى يُستوفى الشرط`, still.invalid === 'true' && still.shown && still.value === 'قصير', JSON.stringify(still));
    await page.type(' ثم وصف كافٍ للمشروع');
    const cleared = await page.ev(`({ invalid: document.activeElement.getAttribute('aria-invalid'), shown: !!document.querySelector('[data-field] p.text-danger') })`);
    check(`${tag}: الخطأ يزول فور التصحيح`, cleared.invalid === null && !cleared.shown, JSON.stringify(cleared));

    // الخطوة الثالثة بلا وسيلة تواصل: خطأ مشترك مرتبط بالحقلين
    if (c.mode === 'tap') { await page.ev(`window.__h.byText('button', ${JSON.stringify(R.next)}).scrollIntoView({ block: 'center', behavior: 'instant' })`); await page.tap(nextBtn); } else await clickText(page, R.next);
    await sleep(350);
    await clickText(page, R.next);
    await waitFor(page, `document.querySelector('[aria-current="step"]')?.textContent.trim() === '3'`);
    const submitBtn = `js:window.__h.byText('button', ${JSON.stringify(R.submit)})`;
    await page.ev(`window.__h.byText('button', ${JSON.stringify(R.submit)}).scrollIntoView({ block: 'center', behavior: 'instant' })`);
    await sleep(200);
    if (c.mode === 'tap') await page.tap(submitBtn);
    else { await page.ev(`window.__h.byText('button', ${JSON.stringify(R.submit)}).focus()`); await page.key('Enter'); }
    await sleep(c.reduced ? 350 : 1100);
    const shared = await page.ev(`(() => {
      const a = document.activeElement; const alert = document.querySelector('[data-error-group] [role="alert"]');
      const email = window.__h.q('input[type=email]'), phone = window.__h.q('input[type=tel]');
      const has = (e) => !!alert && (e.getAttribute('aria-describedby') || '').split(' ').includes(alert.id);
      return { type: a.getAttribute('type'), alert: alert?.textContent.trim() ?? null, email: has(email), phone: has(phone), inv: email.getAttribute('aria-invalid') === 'true' && phone.getAttribute('aria-invalid') === 'true',
        alertRect: alert ? window.__h.rect(alert) : null, emailRect: window.__h.rect(email.closest('[data-field]')), header: window.__h.headerBottom(), vh: window.innerHeight };
    })()`);
    check(`${tag}: خطأ الوسيلة المشترك مرتبط بالبريد والهاتف والتركيز على البريد`, shared.type === 'email' && shared.alert === R.errors.contact && shared.email && shared.phone && shared.inv, JSON.stringify({ type: shared.type, email: shared.email, phone: shared.phone }));
    check(`${tag}: الخطأ المشترك وحقل البريد ظاهران`, shared.alertRect && shared.alertRect.top >= shared.header - 0.5 && shared.emailRect.bottom <= shared.vh + 0.5, `alert.top=${shared.alertRect?.top.toFixed(0)} header=${shared.header.toFixed(0)} email.bottom=${shared.emailRect.bottom.toFixed(0)}`);
    check(`${tag}: بلا أخطاء في الطرفية`, page.errors.length === 0, page.errors.join(' | ').slice(0, 300));
    await page.close();
  }

  // ---- نموذج التواصل
  for (const c of [
    { h: 844, lang: 'ar', mode: 'tap', reduced: false },
    { h: 700, lang: 'en', mode: 'key', reduced: true },
    { h: 700, lang: 'ar', mode: 'key', reduced: true },
    { h: 844, lang: 'en', mode: 'tap', reduced: true },
  ]) {
    const page = await freshPage();
    await page.viewport(390, c.h);
    await page.media('light', c.reduced);
    const C = MSG[c.lang].contact;
    const tag = `تواصل ${c.lang} 390×${c.h} ${c.mode === 'tap' ? 'لمس' : 'لوحة مفاتيح'}`;
    const posts = [];
    let mode = 'error';
    await page.route(
      (url, method) => method === 'POST' && url.includes('/contact-messages/submit'),
      (request) => { posts.push(JSON.parse(request.postData || '{}')); return mode === 'error' ? { status: 500, body: { detail: 'mock', code: 'error' } } : { status: 201, body: { reference_code: 'MSG-0001' } }; },
    );
    await page.goto(`${BASE}/${c.lang}/contact`);
    await page.click('form[novalidate] textarea');
    await page.type('رسالة اختبار محلية لا تُرسل');
    const submit = async () => {
      await page.ev(`window.__h.q('form[novalidate] button[type=submit]').scrollIntoView({ block: 'center', behavior: 'instant' })`);
      await sleep(200);
      if (c.mode === 'tap') await page.tap('form[novalidate] button[type=submit]');
      else { await page.ev(`window.__h.q('form[novalidate] button[type=submit]').focus()`); await page.key('Enter'); }
      await sleep(c.reduced ? 400 : 1100);
    };
    await submit();
    const read = () => page.ev(`(() => {
      const form = document.querySelector('form[novalidate]'); const a = document.activeElement;
      const alert = form.querySelector('[data-error-group] [role="alert"]');
      const email = form.querySelector('input[type=email]'), phone = form.querySelector('input[type=tel]');
      const has = (e, x) => !!x && (e.getAttribute('aria-describedby') || '').split(' ').includes(x.id);
      const emailError = email.closest('[data-field]').querySelector('p.text-danger');
      const group = form.querySelector('[data-error-group]');
      return { focus: a.getAttribute('type') || a.tagName, alert: alert?.textContent.trim() ?? null, emailShared: has(email, alert), phoneShared: has(phone, alert),
        emailInvalid: email.getAttribute('aria-invalid'), phoneInvalid: phone.getAttribute('aria-invalid'), emailError: emailError?.textContent.trim() ?? null, emailOwn: has(email, emailError),
        groupTop: group.getBoundingClientRect().top, alertRect: alert ? window.__h.rect(alert) : null, emailRect: window.__h.rect(email.closest('[data-field]')),
        header: window.__h.headerBottom(), vh: window.innerHeight, message: form.querySelector('textarea').value, emailValue: email.value };
    })()`);
    let s = await read();
    check(`${tag}: بلا وسيلة تواصل — التركيز على البريد والخطأ مرتبط بالحقلين`, s.focus === 'email' && s.alert === C.errors.contact && s.emailShared && s.phoneShared && s.emailInvalid === 'true' && s.phoneInvalid === 'true', JSON.stringify({ focus: s.focus, e: s.emailShared, p: s.phoneShared }));
    check(`${tag}: الشرح والحقل ظاهران تحت الترويسة`, s.alertRect && s.alertRect.top >= s.header - 0.5 && s.alertRect.bottom <= s.vh && s.emailRect.bottom <= s.vh + 0.5, `alert.top=${s.alertRect?.top.toFixed(0)} header=${s.header.toFixed(0)} email.bottom=${s.emailRect.bottom.toFixed(0)} vh=${s.vh}`);
    if (c.lang === 'ar' && c.h === 844) await page.shot(join(OUT, 'validation-contact-ar-390x844.png'));
    check(`${tag}: لا طلب أُرسل مع خطأ تحقق`, posts.length === 0);

    await page.type('not-an-email');
    s = await read();
    check(`${tag}: خطأ الوسيلة يزول حين يُكتب بريد`, s.alert === null && s.emailInvalid === null, JSON.stringify({ alert: s.alert, inv: s.emailInvalid }));
    await submit();
    s = await read();
    check(`${tag}: بريد بصيغة خاطئة — خطأ على الحقل والتركيز عليه`, s.focus === 'email' && s.emailError === C.errors.email && s.emailOwn && s.emailInvalid === 'true' && s.emailRect.top >= s.header - 0.5 && s.emailRect.bottom <= s.vh + 0.5 && posts.length === 0, JSON.stringify({ focus: s.focus, err: s.emailError }));
    await page.type('x');
    s = await read();
    check(`${tag}: الخطأ يبقى والبريد ما زال خاطئًا`, s.emailError === C.errors.email);
    await page.ev(`window.__h.setValue(document.querySelector('form[novalidate] input[type=email]'), 'visitor@example.test')`);
    s = await read();
    check(`${tag}: التصحيح يزيل الخطأ`, s.emailError === null && s.emailInvalid === null);

    await submit(); // خطأ خادم مصطنع
    const err = await page.ev(`(() => { const n = document.querySelector('form[novalidate] [data-form-error]'); const b = window.__h.q('form[novalidate] button[type=submit]'); return { text: n?.textContent.trim() ?? null, rect: n ? window.__h.rect(n) : null, header: window.__h.headerBottom(), vh: window.innerHeight, message: document.querySelector('form[novalidate] textarea').value, email: document.querySelector('form[novalidate] input[type=email]').value, disabled: b.disabled }; })()`);
    check(`${tag}: خطأ الخادم يظهر في الشاشة والقيم باقية`, err.text === C.errors.network && err.rect.top >= err.header - 0.5 && err.rect.bottom <= err.vh && err.message === 'رسالة اختبار محلية لا تُرسل' && err.email === 'visitor@example.test' && !err.disabled && posts.length === 1, JSON.stringify({ text: !!err.text, top: err.rect?.top.toFixed(0), posts: posts.length }));
    if (c.lang === 'ar' && c.h === 844) await page.shot(join(OUT, 'validation-contact-server-error-ar.png'));
    mode = 'ok';
    await submit();
    await waitFor(page, `document.body.textContent.includes('MSG-0001')`);
    check(`${tag}: إعادة محاولة واحدة = طلب واحد ونجاح`, posts.length === 2 && (await page.ev(`document.body.textContent.includes('MSG-0001')`)), `posts=${posts.length}`);
    check(`${tag}: بلا أخطاء في الطرفية`, page.errors.filter((e) => !/500/.test(e)).length === 0, page.errors.join(' | ').slice(0, 300));
    await page.close();
  }
};

// ============================================================ 3 — قائمة الجوال
SECTIONS.nav = async () => {
  for (const reduced of [true, false]) {
    const page = await freshPage();
    const tag = reduced ? 'حركة مخفّضة' : 'بحركة';
    await page.viewport(390, 844);
    await page.media('light', reduced);
    await page.goto(`${BASE}/ar/projects`);
    const trigger = 'button[aria-controls="mobile-nav-panel"]';
    const panelState = () => page.ev(`({ panel: !!document.getElementById('mobile-nav-panel'), overflow: document.body.style.overflow, expanded: document.querySelector('${trigger}')?.getAttribute('aria-expanded') })`);
    const active = () => page.ev(`(() => { const a = document.activeElement; return { body: a === document.body, tag: a.tagName, text: (a.getAttribute('aria-label') || a.textContent || '').trim().slice(0, 30), visible: a.getClientRects().length > 0, inHeader: !!a.closest('header'), inPanel: !!a.closest('#mobile-nav-panel'), isTrigger: a.matches('${trigger}') }; })()`);
    const open = async () => { await page.click(trigger, { scroll: false }); await sleep(reduced ? 200 : 450); };

    for (let round = 1; round <= 3; round++) {
      await open();
      let st = await panelState();
      check(`${tag} #${round}: الدرج يفتح ويقفل التمرير`, st.panel && st.overflow === 'hidden' && st.expanded === 'true', JSON.stringify(st));
      if (round === 1) {
        let contained = true;
        for (let i = 0; i < 24; i++) { await page.key('Tab'); if (!(await active()).inPanel) contained = false; }
        for (let i = 0; i < 6; i++) { await page.key('Tab', { shift: true }); if (!(await active()).inPanel) contained = false; }
        check(`${tag}: Tab وShift+Tab محصوران داخل الدرج وهو ظاهر`, contained);
        const close = await page.ev(`(() => { const b = document.querySelector('#mobile-nav-panel button[aria-label]'); return window.__h.rect(b); })()`);
        check(`${tag}: زر الإغلاق 44×44`, close.width >= 44 && close.height >= 44, `${close.width}×${close.height}`);
        if (reduced) await page.shot(join(OUT, 'nav-drawer-open-390.png'));
      }
      await page.viewport(1024, 768, { mobile: false });
      await sleep(350);
      st = await panelState();
      let a = await active();
      check(`${tag} #${round}: عند 1024 يُغلق الدرج ويعود التمرير`, !st.panel && st.overflow !== 'hidden' && st.expanded === 'false', JSON.stringify(st));
      check(`${tag} #${round}: التركيز على عنصر ظاهر في الترويسة`, !a.body && a.visible && a.inHeader, JSON.stringify(a));
      const seen = [a.text];
      let moved = true;
      for (let i = 0; i < 4; i++) { await page.key('Tab'); const n = await active(); if (n.body || !n.visible || n.text === seen[seen.length - 1]) moved = false; seen.push(n.text); }
      check(`${tag} #${round}: Tab يتنقل فورًا بلا Escape`, moved, seen.join(' → '));
      await page.key('Tab', { shift: true });
      const back = await active();
      check(`${tag} #${round}: Shift+Tab يعود`, !back.body && back.visible && back.text === seen[seen.length - 2], `${seen[seen.length - 1]} ← ${back.text}`);
      if (round === 1 && reduced) await page.shot(join(OUT, 'nav-after-resize-1024-focus.png'));
      await page.viewport(390, 844);
      await sleep(250);
      check(`${tag} #${round}: لا درج عالق بعد العودة إلى 390`, !(await panelState()).panel);
    }

    // إغلاق أثناء حركة الإغلاق ثم تكبير: لا مؤقّت معلّق يعيد الحالة
    await open();
    await page.key('Escape');
    await page.viewport(1024, 768, { mobile: false });
    await sleep(500);
    let st = await panelState();
    check(`${tag}: تكبير أثناء حركة الإغلاق لا يترك حالة عالقة`, !st.panel && st.overflow !== 'hidden');
    await page.viewport(390, 844);
    await sleep(250);

    await open();
    await page.click('#mobile-nav-panel a[aria-current="page"]', { scroll: false });
    await sleep(600);
    st = await panelState();
    let a = await active();
    check(`${tag}: اختيار الصفحة الحالية يغلق الدرج ويعيد التركيز إلى الزر`, !st.panel && st.overflow !== 'hidden' && a.isTrigger && (await page.ev(`location.pathname`)) === '/ar/projects', JSON.stringify({ ...st, focus: a.text }));

    await open();
    await page.key('Escape');
    await sleep(450);
    st = await panelState();
    a = await active();
    check(`${tag}: Escape يغلق ويعيد التركيز`, !st.panel && a.isTrigger);

    await open();
    await page.s('Input.dispatchMouseEvent', { type: 'mousePressed', x: 20, y: 500, button: 'left', clickCount: 1 });
    await page.s('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 20, y: 500, button: 'left', clickCount: 1 });
    await sleep(450);
    check(`${tag}: النقر على الخلفية يغلق`, !(await panelState()).panel);

    await open();
    await page.click('#mobile-nav-panel nav a:not([aria-current])', { scroll: false });
    await waitFor(page, `location.pathname !== '/ar/projects'`);
    await sleep(500);
    st = await panelState();
    check(`${tag}: رابط صفحة أخرى ينتقل ويغلق`, !st.panel && st.overflow !== 'hidden' && (await page.ev(`location.pathname`)) !== '/ar/projects', await page.ev(`location.pathname`));
    check(`${tag}: بلا أخطاء في الطرفية`, page.errors.length === 0, page.errors.join(' | ').slice(0, 300));
    await page.close();
  }
};

// ============================================================ 4 — بحث اللوحة
SECTIONS.search = async () => {
  if (!loggedIn) return note('تخطٍّ', 'يحتاج SHOTS_EMAIL / SHOTS_PASSWORD');
  for (const width of [1024, 1440]) {
    for (const platform of ['MacIntel', 'Win32']) {
      const page = await dashPage(width);
      const ua = await page.ev('navigator.userAgent');
      await page.s('Emulation.setUserAgentOverride', { userAgent: ua, platform });
      await page.route((url) => url.includes('/dashboard/search'), async () => { await sleep(1800); return 'continue'; });
      await page.goto(`${BASE}/dashboard`, { settle: 1800 });
      const measure = () => page.ev(`(() => {
        const input = window.__h.q('input[type=search]'); if (!input) return null;
        const wrap = input.parentElement; const cs = getComputedStyle(input);
        const icon = wrap.querySelector(':scope > svg'); const kbd = wrap.querySelector('kbd'); const loader = wrap.querySelector('.animate-spin');
        const r = window.__h.rect;
        return { dir: cs.direction, input: r(input), icon: r(icon), kbd: r(kbd), kbdText: kbd.textContent, kbdDir: getComputedStyle(kbd).direction, loader: loader ? r(loader) : null,
          padStart: parseFloat(cs.paddingInlineStart), padEnd: parseFloat(cs.paddingInlineEnd), value: input.value, placeholder: input.placeholder };
      })()`);
      let m = await measure();
      const tag = `${width}px ${platform === 'MacIntel' ? '⌘K' : 'Ctrl K'}`;
      if (!m) { check(`${tag}: حقل البحث ظاهر`, false); await page.close(); continue; }
      check(`${tag}: نص الاختصار صحيح واتجاهه LTR`, m.kbdText === (platform === 'MacIntel' ? '⌘K' : 'Ctrl K') && m.kbdDir === 'ltr' && m.dir === 'rtl', `${m.kbdText} ${m.kbdDir}`);
      // RTL: الأيقونة عند البداية (يمين) والاختصار عند النهاية (يسار)
      const gap = m.icon.left - m.kbd.right;
      check(`${tag}: الاختصار عند نهاية الحقل والأيقونة عند بدايته بلا تراكب`, m.kbd.right < m.icon.left && gap > 100 && m.kbd.left >= m.input.left && m.icon.right <= m.input.right, `gap=${gap.toFixed(0)}px`);
      const textLeft = m.input.left + m.padEnd; const textRight = m.input.right - m.padStart;
      check(`${tag}: النص المكتوب والتلميح لا يبلغان الأيقونة ولا الاختصار`, textLeft >= m.kbd.right + 4 && textRight <= m.icon.left - 4, `text=[${textLeft.toFixed(0)}, ${textRight.toFixed(0)}] kbd.right=${m.kbd.right.toFixed(0)} icon.left=${m.icon.left.toFixed(0)}`);
      await page.click('input[type=search]', { scroll: false });
      await page.type('طلبات العملاء والمشاريع الجديدة هذا الشهر كلها');
      await sleep(700);
      m = await measure();
      const o = (a, b) => a.left < b.right && b.left < a.right;
      check(`${tag}: مؤشر التحميل ظاهر بلا تراكب مع الاختصار أو النص`, m.loader && !o(m.loader, m.kbd) && !o(m.loader, m.icon) && m.loader.right <= m.input.left + m.padEnd && m.loader.left > m.kbd.right, m.loader ? `loader=[${m.loader.left.toFixed(0)}, ${m.loader.right.toFixed(0)}] kbd.right=${m.kbd.right.toFixed(0)} pad=${m.padEnd}` : 'لا مؤشر');
      const clip = { x: Math.max(0, m.input.left - 24), y: Math.max(0, m.input.top - 12), width: m.input.width + 48, height: m.input.height + 24, scale: 2 };
      const { data } = await page.s('Page.captureScreenshot', { format: 'png', clip });
      writeFileSync(join(OUT, `search-${width}-${platform === 'MacIntel' ? 'cmd' : 'ctrl'}.png`), Buffer.from(data, 'base64'));
      check(`${tag}: بلا تمرير أفقي`, !(await page.ev('window.__h.overflowX()')));
      await page.close();
    }
  }
};

// ============================================================ 5 — الروابط
async function runAxe(page, rules) {
  if (!AXE_PATH || !existsSync(AXE_PATH)) return null;
  await page.ev(readFileSync(AXE_PATH, 'utf8') + '; true');
  return page.ev(`axe.run(document, ${rules ? `{ runOnly: ${JSON.stringify(rules)} }` : '{}'}).then((r) => r.violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length, sample: v.nodes[0]?.target?.join(' ') })))`);
}

SECTIONS.links = async () => {
  if (!AXE_PATH || !existsSync(AXE_PATH)) note('axe', 'AXE_PATH غير مضبوط — يُفحص التسطير المحسوب فقط');
  for (const lang of ['ar', 'en']) {
    for (const scheme of ['light', 'dark']) {
      for (const [path, target] of [['login', 'register'], ['register', 'login']]) {
        const page = await freshPage();
        await page.viewport(390, 844);
        await page.media(scheme, true);
        await page.goto(`${BASE}/${lang}/${path}`);
        const link = `main a[href$="/${target}"]`;
        const st = await page.ev(`(() => { const a = window.__h.q(${JSON.stringify(link)}); if (!a) return null; const cs = getComputedStyle(a); return { line: cs.textDecorationLine, text: a.textContent.trim(), inText: a.parentElement.textContent.trim().length > a.textContent.trim().length }; })()`);
        const tag = `${path} ${lang} ${scheme}`;
        check(`${tag}: الرابط مسطَّر في حالته العادية`, st && st.line.includes('underline') && st.inText, JSON.stringify(st));
        await page.key('Tab');
        await page.ev(`window.__h.q(${JSON.stringify(link)}).focus()`);
        const focus = await page.ev(`(() => { const cs = getComputedStyle(document.activeElement); return { visible: document.activeElement.matches(':focus-visible'), outline: cs.outlineStyle + ' ' + cs.outlineWidth, shadow: cs.boxShadow }; })()`);
        check(`${tag}: تركيز لوحة المفاتيح ظاهر`, focus.visible && ((!focus.outline.startsWith('none') && !focus.outline.endsWith(' 0px')) || focus.shadow !== 'none'), JSON.stringify(focus));
        const violations = await runAxe(page, ['link-in-text-block']);
        if (violations) check(`${tag}: axe link-in-text-block`, violations.length === 0, JSON.stringify(violations));
        if (lang === 'ar' && path === 'login') await page.shot(join(OUT, `links-login-ar-390-${scheme}.png`));
        await page.close();
      }
    }
  }
  if (!loggedIn) return note('رابط أول مقال', 'يحتاج دخولًا — تُخطّي');
  for (const scheme of ['light', 'dark']) {
    const page = await dashPage(1440);
    await page.media(scheme, true);
    // حالة «لم تكتب مقالًا بعد» بلا تعديل البيانات: ردّ اللوحة يُعدَّل في المتصفح وحده
    await page.route(
      (url, method) => method === 'GET' && /\/dashboard\/(summary|overview|home)/.test(url),
      async (request) => {
        const upstream = await fetch(request.url, { headers: { Cookie: cookieHeader, Accept: 'application/json' } });
        const body = await upstream.json();
        if (body && typeof body === 'object') body.my_posts = { ...(body.my_posts ?? {}), items: [], recent: [], results: [], total: 0, count: 0, drafts: 0, in_review: 0, published: 0 };
        return { status: upstream.status, body };
      },
    );
    await page.goto(`${BASE}/dashboard`, { settle: 2200 });
    const st = await page.ev(`(() => { const a = window.__h.q('main p a[href="/dashboard/blog/posts"], p a[href="/dashboard/blog/posts"]'); if (!a) return null; return { line: getComputedStyle(a).textDecorationLine, text: a.textContent.trim() }; })()`);
    if (!st) note(`اللوحة ${scheme}: رابط أول مقال`, 'القسم الفارغ لم يظهر في البيانات المحلية — لم يُفحص في المتصفح');
    else {
      check(`اللوحة ${scheme}: رابط «ابدأ أول مقال» مسطَّر`, st.line.includes('underline'), JSON.stringify(st));
      const violations = await runAxe(page, ['link-in-text-block']);
      if (violations) check(`اللوحة ${scheme}: axe link-in-text-block`, violations.length === 0, JSON.stringify(violations));
      await page.ev(`window.__h.q('p a[href="/dashboard/blog/posts"]').scrollIntoView({ block: 'center' })`);
      await page.shot(join(OUT, `links-dashboard-first-post-${scheme}.png`));
    }
    await page.close();
  }
};

// ============================================================ 6 — المرشحات
SECTIONS.filters = async () => {
  const chip = `(() => { const a = document.querySelector('a.rounded-full[data-active="true"]'); if (!a) return null; const cs = getComputedStyle(a); const track = a.closest('[class*="group/indicator"]'); const ind = track?.querySelector(':scope > span[aria-hidden]'); const page = getComputedStyle(document.body).backgroundColor;
    return { text: a.textContent.trim(), current: a.getAttribute('aria-current'), bg: cs.backgroundColor, color: cs.color, ready: track?.getAttribute('data-indicator') ?? null,
      ownContrast: cs.backgroundColor === 'rgba(0, 0, 0, 0)' ? null : window.__h.contrast(cs.color, cs.backgroundColor), pageContrast: window.__h.contrast(cs.color, page),
      ind: ind ? { ...window.__h.rect(ind), bg: getComputedStyle(ind).backgroundColor, contrast: window.__h.contrast(cs.color, getComputedStyle(ind).backgroundColor) } : null, rect: window.__h.rect(a) }; })()`;
  for (const scheme of ['light', 'dark']) {
    for (const url of ['/ar/projects', '/ar/projects?sector=education', '/ar/projects?product=1', '/en/projects?sector=education']) {
      const page = await freshPage();
      await page.viewport(390, 844);
      await page.media(scheme, true);
      await page.s('Emulation.setScriptExecutionDisabled', { value: true });
      await page.goto(`${BASE}${url}`, { waitHydration: false, settle: 500 });
      const st = await page.ev(chip);
      const tag = `بلا JS ${scheme} ${url}`;
      if (!st) { note(tag, 'لا مرشحات في البيانات المحلية لهذا الرابط'); await page.close(); continue; }
      check(`${tag}: الخيار المحدد بخلفية متباينة و aria-current`, st.current === 'page' && st.ownContrast !== null && st.ownContrast >= 4.5 && st.ind === null, `bg=${st.bg} تباين=${st.ownContrast?.toFixed(2)} (على الصفحة ${st.pageContrast.toFixed(2)})`);
      if (url.includes('sector') && url.startsWith('/ar')) await page.shot(join(OUT, `filters-no-js-${scheme}.png`));
      await page.close();
    }
  }

  // جافاسكربت متأخرة: الخلفية من الخادم حتى يجهز المؤشر
  {
    const page = await freshPage();
    await page.viewport(390, 844);
    // الحزم مخزَّنة من صفحات سابقة في المتصفح نفسه؛ بلا تعطيل الذاكرة لا تُعترض
    await page.s('Network.setCacheDisabled', { cacheDisabled: true });
    // عامل الخدمة سجّلته صفحات سابقة ويقدّم الحزم من ذاكرته فلا يُعترض التأخير
    await page.s('Network.setBypassServiceWorker', { bypass: true });
    await page.s('Fetch.enable', { patterns: [{ urlPattern: '*/_next/static/chunks/*' }] });
    page.routes.unshift({ match: (url) => url.includes('/_next/static/chunks/'), handle: async () => { await sleep(2500); return 'continue'; } });
    await page.s('Page.navigate', { url: `${BASE}/ar/projects?sector=education` });
    await sleep(1300);
    const early = await page.ev(chip);
    check('JS متأخرة: قبل الترطيب الخيار مقروء بخلفيته', early && early.ownContrast >= 4.5 && early.ready === null, `bg=${early?.bg} ready=${early?.ready}`);
    await page.shot(join(OUT, 'filters-delayed-js-before-hydration.png'));
    await waitFor(page, `document.querySelector('a.rounded-full[data-active="true"]')?.closest('[class*="group/indicator"]')?.getAttribute('data-indicator') === 'ready'`, 15000);
    await sleep(500);
    const late = await page.ev(chip);
    check('JS متأخرة: بعد الترطيب المؤشر يحمل الخلفية', late.ready === 'ready' && late.bg === 'rgba(0, 0, 0, 0)' && late.ind && late.ind.contrast >= 4.5 && Math.abs(late.ind.left - late.rect.left) <= 1 && Math.abs(late.ind.width - late.rect.width) <= 1, JSON.stringify({ bg: late.bg, ind: late.ind && { l: late.ind.left, w: late.ind.width, c: late.ind.contrast.toFixed(2) }, rect: { l: late.rect.left, w: late.rect.width } }));
    await page.close();
  }

  // جافاسكربت تعمل: الانتقال بين المرشحات والمؤشر يتبع
  {
    const page = await freshPage();
    await page.viewport(1440, 900);
    await page.goto(`${BASE}/ar/projects?sector=education`);
    let st = await page.ev(chip);
    check('JS تعمل: رابط مفلتر مباشر — المؤشر خلف «التعليم»', st.ready === 'ready' && st.current === 'page' && st.ind && Math.abs(st.ind.left - st.rect.left) <= 1 && st.ind.contrast >= 4.5, st.text);
    const hasTransition = await page.ev(`getComputedStyle(document.querySelector('a.rounded-full[data-active="true"]').closest('[class*="group/indicator"]').querySelector(':scope > span[aria-hidden]')).transitionProperty`);
    await page.media('light', false);
    await sleep(100);
    const motion = await page.ev(`getComputedStyle(document.querySelector('a.rounded-full[data-active="true"]').closest('[class*="group/indicator"]').querySelector(':scope > span[aria-hidden]')).transitionProperty`);
    check('الانتقال المنزلق باقٍ (ويتوقف مع الحركة المخفّضة)', motion.includes('transform') && !hasTransition.includes('transform'), `حركة: ${motion} | مخفّضة: ${hasTransition}`);
    await page.click(`js:Array.from(document.querySelectorAll('a.rounded-full[data-active="false"]')).find((a) => a.getAttribute('href').endsWith('/projects'))`);
    await waitFor(page, `location.search === ''`);
    await sleep(700);
    st = await page.ev(chip);
    check('JS تعمل: اختيار «الكل» ينقل aria-current والمؤشر', st.text === MSG.ar.common.all && st.current === 'page' && st.ind && Math.abs(st.ind.left - st.rect.left) <= 1 && st.bg === 'rgba(0, 0, 0, 0)', JSON.stringify({ text: st.text, bg: st.bg }));
    await page.shot(join(OUT, 'filters-hydrated-1440.png'));
    // مستخدم آخر للمؤشر: روابط الترويسة
    const nav = await page.ev(`(() => { const a = document.querySelector('header a[data-active="true"]'); const ind = a?.closest('[class*="group/indicator"]')?.querySelector(':scope > span[aria-hidden]'); return a && ind ? { d: Math.abs(ind.getBoundingClientRect().left - a.getBoundingClientRect().left), color: getComputedStyle(a).color, bg: getComputedStyle(ind).backgroundColor } : null; })()`);
    check('روابط الترويسة: المؤشر ما زال خلف الرابط النشط', nav && nav.d <= 1, JSON.stringify(nav));
    check('بلا أخطاء في الطرفية', page.errors.length === 0, page.errors.join(' | ').slice(0, 300));
    await page.close();
  }
  if (loggedIn) {
    const page = await dashPage(1440);
    await page.goto(`${BASE}/dashboard/settings`, { settle: 2000 });
    const tabs = await page.ev(`(() => { const a = document.querySelector('[data-active="true"]'); const ind = a?.closest('[class*="group/indicator"]')?.querySelector(':scope > span[aria-hidden]'); return a && ind ? { d: Math.abs(ind.getBoundingClientRect().left - a.getBoundingClientRect().left), w: ind.getBoundingClientRect().width } : null; })()`);
    check('تبويبات الإعدادات: المؤشر يعمل', tabs && tabs.d <= 1 && tabs.w > 0, JSON.stringify(tabs));
    await page.close();
  }
};

// ============================================================ 7 — بلا اتصال
SECTIONS.offline = async () => {
  for (const lang of ['ar', 'en']) {
    const page = await freshPage();
    await page.viewport(390, 844);
    const C = MSG[lang].contact;
    const posts = [];
    let mode = 'fail';
    await page.route(
      (url, method) => method === 'POST' && url.includes('/contact-messages/submit'),
      () => { posts.push(1); return mode === 'fail' ? 'fail' : { status: 201, body: { reference_code: 'MSG-0002' } }; },
    );
    await page.goto(`${BASE}/${lang}/contact`);
    await page.click('form[novalidate] input[type=email]');
    await page.type('visitor@example.test');
    await page.click('form[novalidate] textarea');
    await page.type('رسالة تبقى بلا اتصال');
    const st = () => page.ev(`(() => { const f = document.querySelector('form[novalidate]'); const b = f.querySelector('button[type=submit]'); const d = b.getAttribute('aria-describedby'); const n = d ? document.getElementById(d) : null; return { disabled: b.disabled, note: n?.textContent.trim() ?? null, role: n?.getAttribute('role') ?? null, message: f.querySelector('textarea').value, email: f.querySelector('input[type=email]').value, alert: f.querySelector('[data-form-error]')?.textContent.trim() ?? null }; })()`);
    let s = await st();
    check(`تواصل ${lang}: متصل — الإرسال مفعّل بلا إشعار`, !s.disabled && s.note === null);
    await page.offline(true);
    s = await st();
    check(`تواصل ${lang}: بلا اتصال — الإرسال معطّل بشرح مترجم وميسّر`, s.disabled && s.note === C.offline && s.role === 'status', JSON.stringify(s));
    await page.shot(join(OUT, `offline-contact-${lang}-390.png`));
    await page.ev(`document.querySelector('form[novalidate] input[type=email]').focus()`);
    await page.key('Enter');
    await page.ev(`document.querySelector('form[novalidate]').requestSubmit()`);
    await sleep(400);
    s = await st();
    check(`تواصل ${lang}: Enter بلا اتصال لا يرسل والقيم باقية`, posts.length === 0 && s.message === 'رسالة تبقى بلا اتصال' && s.email === 'visitor@example.test', `posts=${posts.length}`);
    await page.offline(false);
    await sleep(1200);
    s = await st();
    check(`تواصل ${lang}: عودة الاتصال تعيد الزر، ولا إعادة إرسال تلقائية`, !s.disabled && s.note === null && posts.length === 0, `posts=${posts.length}`);
    await page.click('form[novalidate] button[type=submit]');
    await sleep(700);
    s = await st();
    check(`تواصل ${lang}: انقطاع أثناء الطلب — خطأ ظاهر والقيم باقية`, posts.length === 1 && s.alert === C.errors.network && s.message === 'رسالة تبقى بلا اتصال' && !s.disabled, JSON.stringify({ posts: posts.length, alert: !!s.alert }));
    await sleep(1500);
    check(`تواصل ${lang}: لا إعادة محاولة تلقائية بعد الفشل`, posts.length === 1, `posts=${posts.length}`);
    mode = 'ok';
    await page.click('form[novalidate] button[type=submit]');
    await waitFor(page, `document.body.textContent.includes('MSG-0002')`);
    check(`تواصل ${lang}: إعادة محاولة واحدة مقصودة = طلب واحد`, posts.length === 2 && (await page.ev(`document.body.textContent.includes('MSG-0002')`)), `posts=${posts.length}`);
    await page.close();
  }

  // نموذج الطلب: الزر نفسه يتبع الاتصال
  {
    const page = await freshPage();
    await page.viewport(390, 844);
    const R = MSG.ar.requestForm;
    const posts = [];
    await page.route((url, method) => method === 'POST' && url.includes('/project-requests/submit'), () => { posts.push(1); return { status: 201, body: { reference_code: 'TEST-0002' } }; });
    await page.goto(`${BASE}/ar/request-quote`);
    await page.click('textarea');
    await page.type('وصف كافٍ لطلب تجريبي محلي');
    await clickText(page, R.next); await sleep(250);
    await clickText(page, R.next); await sleep(250);
    await page.click('input[type=email]');
    await page.type('visitor@example.test');
    await page.offline(true);
    const s = await page.ev(`(() => { const b = window.__h.byText('button', ${JSON.stringify(R.submit)}); const n = document.getElementById(b.getAttribute('aria-describedby') || '-'); return { disabled: b.disabled, note: n?.textContent.trim() ?? null }; })()`);
    check('طلب ar: بلا اتصال — الإرسال معطّل بشرح', s.disabled && s.note === R.offline, JSON.stringify(s));
    await page.shot(join(OUT, 'offline-quote-ar-390.png'));
    await page.offline(false);
    await sleep(900);
    check('طلب ar: عودة الاتصال بلا إرسال تلقائي', posts.length === 0 && !(await page.ev(`window.__h.byText('button', ${JSON.stringify(R.submit)}).disabled`)));
    await clickText(page, R.submit);
    await waitFor(page, `document.body.textContent.includes('TEST-0002')`);
    check('طلب ar: نقرة واحدة = طلب واحد', posts.length === 1, `posts=${posts.length}`);
    await page.close();
  }

  if (!loggedIn) return note('الإعدادات', 'تحتاج دخولًا — تُخطّيت');
  const page = await dashPage(1440);
  const patches = [];
  let mode = 'fail';
  await page.route(
    (url, method) => method === 'PATCH' && /\/api\/v1\/settings\//.test(url),
    (request) => { patches.push(request.postData); return mode === 'fail' ? 'fail' : { status: 200, body: JSON.parse(request.postData || '{}') }; },
  );
  await page.goto(`${BASE}/dashboard/settings`, { settle: 2200 });
  const field = `js:window.__h.q('form input[type=text], form input:not([type])')`;
  await page.click(field);
  await page.type(' تجربة');
  const st = () => page.ev(`(() => { const f = document.querySelector('form'); const b = f.querySelector('button[type=submit]'); const n = document.getElementById('settings-offline'); const bar = Array.from(document.querySelectorAll('[role="status"]')).find((e) => e.textContent.includes('بلا اتصال'));
    return { disabled: b.disabled, described: b.getAttribute('aria-describedby'), note: n?.textContent.trim() ?? null, noteRole: n?.getAttribute('role') ?? null, bar: bar?.textContent.trim() ?? null, value: window.__h.q('form input[type=text], form input:not([type])').value, alert: Array.from(document.querySelectorAll('[role="alert"]')).map((e) => e.textContent.trim()).join(' | ') }; })()`);
  let s = await st();
  const edited = s.value;
  check('الإعدادات: تعديل ← الحفظ مفعّل', !s.disabled && s.note === null && edited.endsWith(' تجربة'), JSON.stringify(s));
  await page.offline(true);
  s = await st();
  check('الإعدادات: بلا اتصال — الحفظ معطّل بسبب ظاهر بجواره وفي الشريط', s.disabled && s.described === 'settings-offline' && s.noteRole === 'status' && !!s.note && !!s.bar, JSON.stringify(s));
  await page.shot(join(OUT, 'offline-settings-1440.png'));
  await page.ev(`window.__h.q('form input[type=text], form input:not([type])').focus()`);
  await page.key('Enter');
  await page.ev(`document.querySelector('form').requestSubmit()`);
  await sleep(500);
  s = await st();
  check('الإعدادات: Enter بلا اتصال لا يحفظ والتعديل باقٍ', patches.length === 0 && s.value === edited, `patches=${patches.length}`);
  await page.offline(false);
  await sleep(1500);
  s = await st();
  check('الإعدادات: عودة الاتصال تعيد الزر بلا حفظ تلقائي', !s.disabled && s.note === null && s.bar === null && patches.length === 0 && s.value === edited, JSON.stringify({ ...s, patches: patches.length }));
  await page.click('form button[type=submit]');
  await sleep(900);
  s = await st();
  check('الإعدادات: انقطاع أثناء الحفظ — خطأ ظاهر والتعديل باقٍ', patches.length === 1 && s.alert.length > 0 && s.value === edited && !s.disabled, JSON.stringify({ patches: patches.length, alert: s.alert.slice(0, 80) }));
  await sleep(1500);
  check('الإعدادات: لا إعادة حفظ تلقائية بعد الفشل', patches.length === 1, `patches=${patches.length}`);
  mode = 'ok';
  await page.click('form button[type=submit]');
  await sleep(1200);
  check('الإعدادات: إعادة محاولة واحدة مقصودة = طلب واحد', patches.length === 2, `patches=${patches.length}`);
  await page.close();
};

// ============================================================ 8 — مساحات اللمس
SECTIONS.targets = async () => {
  for (const lang of ['ar', 'en']) {
    const page = await freshPage();
    await page.viewport(390, 844);
    await page.goto(`${BASE}/${lang}`);
    await page.ev(`document.querySelector('footer').scrollIntoView({ block: 'start', behavior: 'instant' })`);
    await sleep(400);
    const f = await page.ev(`(() => { const links = window.__h.all('footer a, footer button'); const rects = links.map((e) => ({ ...window.__h.rect(e), text: (e.getAttribute('aria-label') || e.textContent).trim().slice(0, 24) }));
      const small = rects.filter((r) => r.height < 44 || r.width < 44); const overlaps = [];
      for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) if (window.__h.overlap(rects[i], rects[j])) overlaps.push(rects[i].text + ' × ' + rects[j].text);
      return { count: rects.length, small: small.map((r) => r.text + ' ' + Math.round(r.width) + '×' + Math.round(r.height)), overlaps, overflow: window.__h.overflowX(), min: Math.min(...rects.map((r) => r.height)) }; })()`);
    check(`تذييل ${lang} 390: كل الروابط ≥ 44×44`, f.small.length === 0, `${f.count} عنصرًا، أصغر ارتفاع ${f.min}px ${f.small.join('، ')}`);
    check(`تذييل ${lang} 390: بلا تراكب ولا تمرير أفقي`, f.overlaps.length === 0 && !f.overflow, f.overlaps.join('، '));
    await page.shot(join(OUT, `targets-footer-${lang}-390.png`));
    await page.viewport(1440, 900);
    await sleep(300);
    const d = await page.ev(`({ overflow: window.__h.overflowX(), linkHeight: Math.round(window.__h.q('footer nav a').getBoundingClientRect().height) })`);
    check(`تذييل ${lang} 1440: بلا تمرير أفقي والأعمدة مضغوطة`, !d.overflow && d.linkHeight < 30, `ارتفاع الرابط ${d.linkHeight}px`);
    await page.close();
  }
  if (!loggedIn) return note('أقسام الرئيسية', 'تحتاج دخولًا — تُخطّيت');
  for (const width of [1024, 1440]) {
    const page = await dashPage(width, 900);
    await page.goto(`${BASE}/dashboard/content/home`, { settle: 2200 });
    const r = await page.ev(`(() => { const rows = window.__h.all('main ol > li'); const out = { rows: rows.length, small: [], overlaps: [], overflow: window.__h.overflowX(), icon: null };
      for (const row of rows) { const btns = window.__h.all('button, a', row).map((e) => ({ ...window.__h.rect(e), text: (e.getAttribute('aria-label') || e.textContent).trim().slice(0, 22) }));
        for (const b of btns) if (b.width < 44 || b.height < 44) out.small.push(b.text + ' ' + Math.round(b.width) + '×' + Math.round(b.height));
        for (let i = 0; i < btns.length; i++) for (let j = i + 1; j < btns.length; j++) if (window.__h.overlap(btns[i], btns[j])) out.overlaps.push(btns[i].text + ' × ' + btns[j].text);
        const rr = row.getBoundingClientRect(); for (const b of btns) if (b.left < rr.left - 0.5 || b.right > rr.right + 0.5) out.overlaps.push('خارج الصف: ' + b.text); }
      const svg = rows[0]?.querySelector('button svg'); if (svg) out.icon = Math.round(svg.getBoundingClientRect().width);
      const extra = window.__h.all('main section a[href]').map((e) => window.__h.rect(e)).filter((b) => b.height < 44).length; out.extraSmall = extra; return out; })()`);
    check(`أقسام الرئيسية ${width}: الإظهار والترتيب والتحرير ≥ 44×44`, r.rows > 0 && r.small.length === 0 && r.extraSmall === 0, `${r.rows} صفًا ${r.small.slice(0, 4).join('، ')}`);
    check(`أقسام الرئيسية ${width}: الأيقونة بحجمها (16px) بلا تراكب ولا تمرير أفقي`, r.icon === 16 && r.overlaps.length === 0 && !r.overflow, `icon=${r.icon} ${r.overlaps.slice(0, 3).join('، ')}`);
    await page.shot(join(OUT, `targets-home-sections-${width}.png`));
    await page.close();
  }
};

// ============================================================ الخطوط
SECTIONS.type = async () => {
  if (!loggedIn) return note('تخطٍّ', 'يحتاج دخولًا');
  let page = await dashPage(1440);
  await page.goto(`${BASE}/dashboard/crm/requests`, { settle: 2200 });
  const ref = await page.ev(`(() => { const b = window.__h.q('tbody td button'); if (!b) return null; const cs = getComputedStyle(b); return { cls: b.className, dir: cs.direction, numeric: cs.fontVariantNumeric, bidi: cs.unicodeBidi, len: b.textContent.trim().length }; })()`);
  if (!ref) note('زر المرجع', 'لا طلبات في البيانات المحلية');
  else check('زر مرجع الطلب: .num مباشرة، LTR وأرقام جدولية', ref.cls.split(' ').includes('num') && ref.dir === 'ltr' && ref.numeric.includes('tabular-nums'), JSON.stringify(ref));
  await page.close();
  page = await dashPage(1440);
  await page.goto(`${BASE}/dashboard/media`, { settle: 2200 });
  const badge = await page.ev(`(() => { const b = document.querySelector('span[title="بلا نص بديل"]'); if (!b) return null; return { size: getComputedStyle(b).fontSize, sr: b.querySelector('.sr-only')?.textContent ?? null, cls: b.className }; })()`);
  if (!badge) note('شارة «بلا نص بديل»', 'لا صورة بلا نص بديل في البيانات المحلية — فُحصت في المصدر فقط');
  else check('شارة «بلا نص بديل»: بلا صنف 11px والتسمية لقارئ الشاشة باقية', !badge.cls.includes('text-[11px]') && parseFloat(badge.size) >= 12 && badge.sr === 'بلا نص بديل', JSON.stringify(badge));
  await page.close();
};

// ============================================================ الترطيب (418)
SECTIONS.hydration = async () => {
  for (const path of ['/ar/projects', '/ar/services']) {
    const hits = [];
    let loads = 0;
    for (const width of [390, 1440]) {
      for (let i = 0; i < 6; i++) {
        const page = await freshPage();
        await page.s('Network.setCacheDisabled', { cacheDisabled: true });
        await page.s('Network.setBypassServiceWorker', { bypass: true });
        await page.viewport(width, 844);
        await page.goto(`${BASE}${path}`, { settle: 1200 });
        loads++;
        for (const error of page.errors) hits.push(`${width}#${i + 1}: ${error.slice(0, 220)}`);
        await page.close();
      }
    }
    check(`${path}: ${loads} تحميلًا باردًا بلا خطأ ترطيب ولا خطأ طرفية`, hits.length === 0, hits.join(' || '));
  }
};

// ============================================================ جولة عامة
SECTIONS.smoke = async () => {
  const publicPaths = ['', '/request-quote', '/contact', '/projects', '/services', '/login', '/register'];
  for (const lang of ['ar', 'en']) {
    for (const [width, height] of [[390, 844], [1440, 900]]) {
      for (const scheme of ['light', 'dark']) {
        const bad = [];
        for (const path of publicPaths) {
          const page = await freshPage();
          await page.viewport(width, height);
          await page.media(scheme, true);
          await page.goto(`${BASE}/${lang}${path}`, { settle: 700 });
          const st = await page.ev(`({ overflow: window.__h.overflowX(), dir: document.documentElement.dir, h1: !!document.querySelector('h1'), clipped: Array.from(document.querySelectorAll('h1, h2, button, a')).filter((e) => e.getClientRects().length && e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).overflow === 'hidden' && !e.className.includes('truncate') && !e.className.includes('line-clamp') && !e.classList.contains('sr-only')).length })`);
          if (st.overflow) bad.push(`${path || '/'}: تمرير أفقي`);
          if (st.dir !== (lang === 'ar' ? 'rtl' : 'ltr')) bad.push(`${path || '/'}: اتجاه ${st.dir}`);
          if (st.clipped) bad.push(`${path || '/'}: ${st.clipped} نص مقصوص`);
          if (page.errors.length) bad.push(`${path || '/'}: ${page.errors[0].slice(0, 160)}`);
          if (path === '' || (path === '/request-quote' && scheme === 'light') || (path === '/contact' && scheme === 'dark')) {
            await page.shot(join(OUT, `page-${lang}${path.replace(/\//g, '-') || '-home'}-${width}-${scheme}.png`));
          }
          await page.close();
        }
        check(`الموقع ${lang} ${width}px ${scheme}: ${publicPaths.length} صفحات بلا أخطاء ولا تمرير أفقي ولا نص مقصوص`, bad.length === 0, bad.join(' | '));
      }
    }
  }
  if (!loggedIn) return note('اللوحة', 'تحتاج دخولًا — تُخطّيت');
  for (const width of [1024, 1440]) {
    const bad = [];
    for (const path of ['', '/crm/requests', '/settings', '/content/home', '/media']) {
      const page = await dashPage(width, 900);
      await page.goto(`${BASE}/dashboard${path}`, { settle: 2000 });
      if (await page.ev('window.__h.overflowX()')) bad.push(`${path || '/'}: تمرير أفقي`);
      if (page.errors.length) bad.push(`${path || '/'}: ${page.errors[0].slice(0, 160)}`);
      // لقطات اللوحة التي لا تعرض سجلات عملاء فقط
      if (path === '/settings' || path === '/content/home') await page.shot(join(OUT, `dash${path.replace(/\//g, '-')}-${width}.png`));
      await page.close();
    }
    check(`اللوحة ${width}px: 5 شاشات بلا أخطاء ولا تمرير أفقي`, bad.length === 0, bad.join(' | '));
  }
};

// ------------------------------------------------------------------ التشغيل
for (const [name, run] of Object.entries(SECTIONS)) {
  if (ONLY && !ONLY.includes(name)) continue;
  section = name;
  try {
    await run();
  } catch (error) {
    check('اكتمل القسم بلا استثناء', false, error.stack?.split('\n').slice(0, 3).join(' ') ?? String(error));
  }
}
await browser.close();

const failed = results.filter((r) => r.ok === false);
const passed = results.filter((r) => r.ok === true);
writeFileSync(join(OUT, ONLY ? `results-${ONLY.join('-')}.json` : 'results.json'), JSON.stringify({ base: BASE, at: new Date().toISOString(), passed: passed.length, failed: failed.length, results }, null, 2));
console.log(`\n${passed.length} نجح، ${failed.length} فشل، ${results.length - passed.length - failed.length} ملاحظة`);
for (const f of failed) console.log(`  ✗ [${f.section}] ${f.name} — ${f.detail}`);
process.exit(failed.length ? 1 : 0);
