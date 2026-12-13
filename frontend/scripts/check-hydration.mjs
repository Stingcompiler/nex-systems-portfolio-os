// فحص انحدار لخطأ الترطيب 418 المتقطع في صفحات الموقع (أعمالنا خاصة).
//
//   BASE_URL=http://localhost:3011 node scripts/check-hydration.mjs [مسار،مسار…]
//
// يحتاج الواجهة تعمل (next start أو next dev)، وGoogle Chrome (CHROME) للجزء الثاني.
//   LOADS   عدد التحميلات الباردة لكل مسار وعرض (الافتراضي 3؛ 0 للفحص البنيوي وحده)
//   DELAY   تأخير وحدة error.tsx بالمللي ثانية (الافتراضي 2500)
//
// السبب: Next يمرّر error.tsx (وحدة عميل) خاصيةً لعنصر الموجّه الذي يحمل الصفحة.
// إن بدأ الترطيب قبل وصول الوحدة صار ذلك العنصر «كسولًا»، فإن كان ابنًا مباشرًا
// لعنصر HTML (كان <main> في تخطيط الموقع) علّق React وهو يطابق ذلك العنصر، وإعادة
// React 19.2 تطالب به من موضع أبنائه فتفشل (418) وتُرسم الصفحة كلها من جديد.
// React 19.3 أصلح الإعادة، وNext 15 يحمل 19.2.
//
// جزءان:
// 1. بنيوي وحتمي: يقرأ حمولة RSC في الصفحة ويفشل إن وجد عنصر HTML ابنه المباشر
//    عنصر موجّه يحمل وحدة عميل (error/loading/…). هذا شرط الخطأ نفسه.
// 2. سلوكي: يؤخّر طلب وحدة error.tsx للموقع وحدها فيبدأ الترطيب قبلها، ويعدّ
//    أخطاء الترطيب. احتمالي: على الكود القديم يفشل في نحو 1 من 12 تحميلًا محليًا
//    و1 من 3 على بيانات الإنتاج، فلا يُعتمد عليه وحده.
//
// كل طلب كتابة إلى /api/v1 (عدّاد المشاهدات مثلًا) يُجاب في المتصفح ولا يصل الخادم.
import { launch, sleep } from './lib/cdp.mjs';

const BASE = (process.env.BASE_URL ?? 'http://localhost:3011').replace(/\/$/, '');
const PATHS = process.argv[2]?.split(',') ?? ['/ar/projects', '/en/projects', '/ar/services', '/ar'];
const LOADS = Number(process.env.LOADS ?? 3);
const DELAY = Number(process.env.DELAY ?? 2500);
const WIDTHS = [390, 1440];
const failures = [];

// ------------------------------------------------------------ 1. بنيوي

/** حمولة RSC كما دفعها الخادم في self.__next_f، صفًّا صفًّا */
function flightRows(html) {
  const pushes = [...html.matchAll(/self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g)];
  const flight = pushes.map((m) => JSON.parse(m[1])).join('');
  return flight.split(/\n(?=[0-9a-f]+:)/).map((row) => row.slice(row.indexOf(':') + 1));
}

const isElement = (node) => Array.isArray(node) && node[0] === '$' && typeof node[1] === 'string' && node.length === 4;
const isHostType = (type) => /^[a-z][a-z0-9-]*$/.test(type);
const ROUTER_MODULE_PROPS = ['error', 'loading', 'notFound', 'forbidden', 'unauthorized'];
// عنصر الموجّه (OuterLayoutRouter) الذي يحمل وحدة عميل في خصائصه: قد يصل كسولًا
const isBlockableRouter = (node) =>
  isElement(node) && node[3]?.parallelRouterKey !== undefined &&
  ROUTER_MODULE_PROPS.some((prop) => typeof node[3][prop] === 'string' && node[3][prop].startsWith('$') && node[3][prop] !== '$undefined');

function findHostWrappedRouters(node, found = []) {
  if (Array.isArray(node)) {
    if (isElement(node) && isHostType(node[1])) {
      const children = node[3]?.children;
      const direct = isElement(children) ? [children] : Array.isArray(children) && !isElement(children) ? children : [];
      for (const child of direct) {
        if (isBlockableRouter(child)) {
          const props = node[3];
          found.push(`<${node[1]}${props.id ? `#${props.id}` : ''}${props.className ? ` class="${String(props.className).slice(0, 40)}"` : ''}>`);
        }
      }
    }
    for (const item of node) findHostWrappedRouters(item, found);
  } else if (node && typeof node === 'object') {
    for (const value of Object.values(node)) findHostWrappedRouters(value, found);
  }
  return found;
}

for (const path of PATHS) {
  const response = await fetch(`${BASE}${path}`, { headers: { accept: 'text/html' } });
  const html = await response.text();
  const rows = flightRows(html);
  let parsed = 0;
  const hosts = [];
  for (const row of rows) {
    if (!/^[[{]/.test(row)) continue;
    try { findHostWrappedRouters(JSON.parse(row), hosts); parsed++; } catch { /* صف نصي */ }
  }
  const routers = rows.join('').split('"parallelRouterKey"').length - 1;
  if (!parsed || !routers) {
    failures.push(`${path}: لم تُقرأ حمولة RSC (${response.status}) — الفحص البنيوي لم يختبر شيئًا`);
    console.log(`✗ بنية ${path}: لا حمولة RSC`);
  } else if (hosts.length) {
    failures.push(`${path}: عنصر الموجّه ابن مباشر لـ ${hosts.join('، ')} — غلّفه بعنصر بلا DOM (Fragment بمفتاح) كما في (site)/layout.tsx`);
    console.log(`✗ بنية ${path}: ${hosts.join('، ')}`);
  } else {
    console.log(`✓ بنية ${path}: ${routers} موجّهات، لا أحد منها ابن مباشر لعنصر HTML`);
  }
}

// ------------------------------------------------------------ 2. سلوكي

// وحدة error.tsx لمجموعة (site) — في الإنتاج app/%5Blocale%5D/(site)/error-<hash>.js
const isSiteErrorChunk = (url) => {
  const path = decodeURIComponent(new URL(url).pathname);
  return path.includes('/_next/static/') && /\/\(site\)\/error[^/]*\.js$/.test(path);
};
const HYDRATION = /Minified React error #(418|419|423|425)\b|Hydration failed|hydration mismatch|didn't match the client/i;
let total = 0;
let clean = 0;

if (LOADS > 0) {
  const browser = await launch({ port: Number(process.env.CDP_PORT ?? 9634) });
  for (const path of PATHS) {
    for (const width of WIDTHS) {
      for (let i = 1; i <= LOADS; i++) {
        const page = await browser.newPage();
        let delayed = 0;
        // لا كتابة إلى الخادم: كل ما ليس GET تحت /api/v1 يُجاب هنا
        page.routes.push({
          match: (url, method) => url.includes('/api/v1/') && method !== 'GET',
          handle: () => ({ status: 200, body: {} }),
        });
        page.routes.push({
          match: (url) => isSiteErrorChunk(url),
          handle: async () => { delayed++; await sleep(DELAY); return 'continue'; },
        });
        await page.s('Fetch.enable', { patterns: [{ urlPattern: '*/api/v1/*' }, { urlPattern: '*/_next/static/*' }] });
        await page.s('Network.setCacheDisabled', { cacheDisabled: true });
        await page.s('Network.setBypassServiceWorker', { bypass: true });
        await page.viewport(width, 844);
        await page.goto(`${BASE}${path}`, { settle: DELAY + 1500 });
        total++;

        const label = `${path} @${width} #${i}`;
        const hydration = page.errors.filter((e) => HYDRATION.test(e));
        const hydrated = await page.ev(`Object.keys(document.querySelector('main') ?? {}).some((k) => k.startsWith('__react'))`);
        if (!delayed) failures.push(`${label}: لم يُطلب ملف error.tsx للموقع — الفحص السلوكي لم يختبر شيئًا (تغيّر اسم الوحدة؟)`);
        if (hydration.length) failures.push(`${label}: ${hydration[0].split('\n')[0].slice(0, 200)}`);
        if (!hydrated) failures.push(`${label}: <main> لم يترطّب`);
        const ok = !hydration.length && delayed && hydrated;
        if (ok) clean++;
        console.log(`${ok ? '✓' : '✗'} ${label} (أُخّر error.tsx ${delayed}×)`);
        for (const other of page.errors.filter((e) => !HYDRATION.test(e))) console.log(`    · خطأ آخر: ${other.split('\n')[0].slice(0, 160)}`);
        await page.close();
      }
    }
  }
  await browser.close();
  console.log(`\n${clean}/${total} تحميلًا باردًا بلا خطأ ترطيب`);
}

if (failures.length) {
  console.log(failures.map((f) => `✗ ${f}`).join('\n'));
  process.exit(1);
}
