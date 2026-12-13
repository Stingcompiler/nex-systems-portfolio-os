// قياس النقل لزيارة باردة على الجوال (LANDING §4: ≤ 500KB لشبكة low).
//
//   BASE_URL=http://localhost:3011 node scripts/measure-transfer.mjs [/ar /en …]
//   MEASURE_BLOCK='*/analytics/view/*'  يمنع طلبات بعينها أثناء القياس
//
// 390px، بلا تمرير، الذاكرة المؤقتة وعامل الخدمة معطّلان، نحو 3.5 ثانية بعد
// load. يطبع البايتات المنقولة (encodedDataLength) مع جلب المسارات المسبق
// وبدونه، وقائمة ما جُلب مسبقًا. البناء إنتاجي (next start) لا تطويري.
import { launch, sleep } from './lib/cdp.mjs';

const BASE = process.env.BASE_URL ?? 'http://localhost:3011';
const PATHS = process.argv.slice(2).length ? process.argv.slice(2) : ['/ar', '/en'];
const WAIT = Number(process.env.MEASURE_WAIT_MS ?? 3500);
const VERBOSE = process.env.MEASURE_VERBOSE === '1';

const browser = await launch();
const summary = [];
for (const path of PATHS) {
  const page = await browser.newPage();
  await page.s('Network.setCacheDisabled', { cacheDisabled: true });
  await page.s('Network.setBypassServiceWorker', { bypass: true });
  // MEASURE_BLOCK=نمط,نمط: طلبات لا تُرسل (مثل عدّاد الزيارات عند القياس على محتوى الإنتاج)
  if (process.env.MEASURE_BLOCK) {
    await page.s('Network.setBlockedURLs', { urls: process.env.MEASURE_BLOCK.split(',') });
  }
  await page.viewport(390, 844);
  await page.media('light', true);

  const requests = new Map();
  page.on((method, params) => {
    if (method === 'Network.requestWillBeSent') {
      const headers = Object.fromEntries(Object.entries(params.request.headers).map(([k, v]) => [k.toLowerCase(), v]));
      const url = params.request.url;
      const prefetch =
        headers['next-router-prefetch'] === '1' || headers.purpose === 'prefetch' ||
        headers['sec-purpose']?.includes('prefetch') || (url.includes('_rsc=') && headers.rsc === '1');
      requests.set(params.requestId, { url, prefetch, bytes: 0, type: params.type });
    }
    if (method === 'Network.loadingFinished' && requests.has(params.requestId)) {
      requests.get(params.requestId).bytes = params.encodedDataLength;
    }
  });

  await page.goto(`${BASE}${path}`, { settle: WAIT, waitHydration: false });
  const all = [...requests.values()].filter((r) => r.url.startsWith('http'));
  const total = all.reduce((sum, r) => sum + r.bytes, 0);
  const prefetched = all.filter((r) => r.prefetch);
  const prefetchBytes = prefetched.reduce((sum, r) => sum + r.bytes, 0);
  const images = all.filter((r) => r.type === 'Image').sort((a, b) => b.bytes - a.bytes);
  summary.push({ path, total, withoutPrefetch: total - prefetchBytes, prefetchBytes, requests: all.length });

  console.log(`\n${path}`);
  console.log(`  مع الجلب المسبق:    ${total.toLocaleString('en')} B  (${all.length} طلبًا)`);
  console.log(`  بلا الجلب المسبق:   ${(total - prefetchBytes).toLocaleString('en')} B`);
  console.log(`  الجلب المسبق:       ${prefetchBytes.toLocaleString('en')} B في ${prefetched.length} طلبات`);
  for (const r of prefetched) console.log(`    ${String(r.bytes).padStart(7)} B  ${new URL(r.url).pathname}`);
  if (images.length) console.log(`  أكبر صورة: ${images[0].bytes.toLocaleString('en')} B ${new URL(images[0].url).pathname}`);
  if (VERBOSE) for (const r of all.sort((a, b) => b.bytes - a.bytes)) console.log(`    ${String(r.bytes).padStart(7)} B ${r.type.padEnd(10)} ${r.prefetch ? 'P ' : '  '}${r.url.replace(BASE, '').slice(0, 110)}`);
  await page.close();
}
await browser.close();
console.log('\n' + JSON.stringify(summary));
