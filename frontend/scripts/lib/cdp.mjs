// متصفح Chrome بلا واجهة عبر CDP مباشرة — بلا مكتبة، كما في shots.mjs.
// تستخدمه فحوص السلوك (check-ui-fixes.mjs) وقياس النقل (measure-transfer.mjs).
import { spawn } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const KEYS = {
  Tab: { key: 'Tab', code: 'Tab', vk: 9 },
  Enter: { key: 'Enter', code: 'Enter', vk: 13, text: '\r' },
  Escape: { key: 'Escape', code: 'Escape', vk: 27 },
  Space: { key: ' ', code: 'Space', vk: 32, text: ' ' },
};

export async function launch({
  chromePath = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  port = Number(process.env.CDP_PORT ?? 9633),
} = {}) {
  const profile = join(tmpdir(), `cdp-${process.pid}-${Date.now()}`);
  const headless = chromePath.includes('headless-shell') ? [] : ['--headless=new'];
  const chrome = spawn(
    chromePath,
    [...headless, '--disable-gpu', '--hide-scrollbars', `--remote-debugging-port=${port}`,
      `--user-data-dir=${profile}`, '--no-first-run', '--lang=ar', 'about:blank'],
    { stdio: 'ignore' },
  );
  let version;
  for (let i = 0; i < 75 && !version; i++) {
    try { version = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json(); } catch { await sleep(200); }
  }
  if (!version) throw new Error('تعذّر تشغيل Chrome — اضبط CHROME على مساره');
  const ws = new WebSocket(version.webSocketDebuggerUrl);
  await new Promise((resolve) => ws.addEventListener('open', resolve, { once: true }));

  let seq = 0;
  const pending = new Map();
  const listeners = new Map(); // sessionId → Set<fn>
  ws.addEventListener('message', (event) => {
    const message = JSON.parse(event.data);
    if (message.id && pending.has(message.id)) {
      pending.get(message.id)(message);
      pending.delete(message.id);
    } else if (message.method) {
      for (const fn of listeners.get(message.sessionId) ?? []) fn(message.method, message.params);
    }
  });
  const send = (method, params = {}, sessionId) =>
    new Promise((resolve, reject) => {
      const id = ++seq;
      const timer = setTimeout(() => reject(new Error(`${method}: timeout`)), 60_000);
      pending.set(id, (message) => {
        clearTimeout(timer);
        if (message.error) reject(new Error(`${method}: ${message.error.message}`));
        else resolve(message.result);
      });
      ws.send(JSON.stringify({ id, method, params, sessionId }));
    });

  async function newPage() {
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    const s = (method, params) => send(method, params, sessionId);
    const handlers = new Set();
    listeners.set(sessionId, handlers);

    const page = {
      s,
      errors: [], // أخطاء الطرفية والاستثناءات منذ آخر clearErrors
      requests: [], // { url, method } لكل طلب صادر
      routes: [], // { match(url, method), handle(request) → { status, body } | 'fail' | 'continue' }
      on: (fn) => handlers.add(fn),
      off: (fn) => handlers.delete(fn),
    };

    handlers.add((method, params) => {
      if (method === 'Runtime.exceptionThrown') {
        const d = params.exceptionDetails;
        page.errors.push(`${d.text} ${d.exception?.description ?? ''}`.trim());
      }
      if (method === 'Runtime.consoleAPICalled' && params.type === 'error') {
        page.errors.push(params.args.map((a) => a.value ?? a.description ?? '').join(' '));
      }
      if (method === 'Network.requestWillBeSent') {
        page.requests.push({ url: params.request.url, method: params.request.method });
      }
      if (method === 'Fetch.requestPaused') {
        const { requestId, request } = params;
        const route = page.routes.find((r) => r.match(request.url, request.method));
        Promise.resolve(route ? route.handle(request) : 'continue')
          .then((outcome) => {
            if (outcome === 'fail') return s('Fetch.failRequest', { requestId, errorReason: 'InternetDisconnected' });
            if (!outcome || outcome === 'continue') return s('Fetch.continueRequest', { requestId });
            return s('Fetch.fulfillRequest', {
              requestId,
              responseCode: outcome.status ?? 200,
              responseHeaders: [{ name: 'Content-Type', value: 'application/json' }],
              body: Buffer.from(JSON.stringify(outcome.body ?? {})).toString('base64'),
            });
          })
          .catch(() => undefined);
      }
    });

    await s('Page.enable');
    await s('Runtime.enable');
    await s('Network.enable');

    page.ev = async (expression) => {
      const { result, exceptionDetails } = await s('Runtime.evaluate', {
        expression, returnByValue: true, awaitPromise: true,
      });
      if (exceptionDetails) throw new Error(`evaluate: ${exceptionDetails.exception?.description ?? exceptionDetails.text}`);
      return result.value;
    };
    page.viewport = (width, height, { mobile = width < 768 } = {}) =>
      Promise.all([
        s('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: mobile ? 2 : 1, mobile }),
        s('Emulation.setTouchEmulationEnabled', { enabled: mobile }),
      ]);
    page.media = (scheme = 'light', reducedMotion = true) =>
      s('Emulation.setEmulatedMedia', { features: [
        { name: 'prefers-color-scheme', value: scheme },
        { name: 'prefers-reduced-motion', value: reducedMotion ? 'reduce' : 'no-preference' },
      ] });
    page.goto = async (url, { settle = 900, waitHydration = true } = {}) => {
      const loaded = new Promise((resolve) => {
        const fn = (method) => { if (method === 'Page.loadEventFired') { handlers.delete(fn); resolve(); } };
        handlers.add(fn);
        setTimeout(resolve, 20_000);
      });
      await s('Page.navigate', { url });
      await loaded;
      if (waitHydration) {
        for (let i = 0; i < 40; i++) {
          const ready = await page.ev(`(() => { const e = document.querySelector('button, a[href]'); return !e || Object.keys(e).some((k) => k.startsWith('__react')); })()`).catch(() => false);
          if (ready) break;
          await sleep(150);
        }
      }
      await sleep(settle);
    };
    /** مركز أول عنصر ظاهر يطابق المحدِّد (أو تعبير JS يعيد عنصرًا) — بإحداثيات النافذة */
    page.center = (target) => page.ev(`(() => {
      const found = ${target.startsWith('js:') ? `(${target.slice(3)})` : `Array.from(document.querySelectorAll(${JSON.stringify(target)})).find((e) => e.getClientRects().length)`};
      if (!found) return null;
      const r = found.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    })()`);
    page.click = async (target, { scroll = true } = {}) => {
      if (scroll) {
        await page.ev(`(() => { const e = ${target.startsWith('js:') ? `(${target.slice(3)})` : `Array.from(document.querySelectorAll(${JSON.stringify(target)})).find((e) => e.getClientRects().length)`}; e && e.scrollIntoView({ block: 'center', behavior: 'instant' }); })()`);
        await sleep(80);
      }
      const point = await page.center(target);
      if (!point) throw new Error(`لا عنصر ظاهر: ${target}`);
      await s('Input.dispatchMouseEvent', { type: 'mouseMoved', ...point });
      await s('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', clickCount: 1 });
      await s('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point, button: 'left', clickCount: 1 });
      await sleep(120);
    };
    /** لمسة حقيقية (تحتاج viewport بـ mobile) عند موضع العنصر الحالي دون تمرير */
    page.tap = async (target) => {
      const point = await page.center(target);
      if (!point) throw new Error(`لا عنصر ظاهر: ${target}`);
      await s('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: point.x, y: point.y }] });
      await s('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await sleep(150);
    };
    page.key = async (name, { shift = false } = {}) => {
      const k = KEYS[name];
      const base = { key: k.key, code: k.code, windowsVirtualKeyCode: k.vk, modifiers: shift ? 8 : 0 };
      await s('Input.dispatchKeyEvent', { type: k.text ? 'keyDown' : 'rawKeyDown', ...base, text: k.text });
      await s('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
      await sleep(60);
    };
    page.type = async (text) => { await s('Input.insertText', { text }); await sleep(60); };
    page.offline = async (offline) => {
      await s('Network.emulateNetworkConditions', { offline, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
      await sleep(250);
    };
    page.route = async (match, handle) => {
      page.routes.unshift({ match, handle });
      await s('Fetch.enable', { patterns: [{ urlPattern: '*/api/v1/*' }] });
    };
    page.unroute = async () => { page.routes.length = 0; await s('Fetch.disable').catch(() => undefined); };
    page.setCookies = async (base, setCookieLines) => {
      const host = new URL(base).hostname;
      for (const line of setCookieLines) {
        const [pair, ...attrs] = line.split(';').map((x) => x.trim());
        const eq = pair.indexOf('=');
        const cookie = { name: pair.slice(0, eq), value: pair.slice(eq + 1), domain: host, path: '/' };
        for (const attr of attrs) {
          if (attr.toLowerCase() === 'httponly') cookie.httpOnly = true;
          if (attr.toLowerCase().startsWith('path=')) cookie.path = attr.slice(5);
        }
        await s('Network.setCookie', cookie);
      }
    };
    page.shot = async (file, { fullPage = false } = {}) => {
      mkdirSync(dirname(file), { recursive: true });
      const params = { format: 'png' };
      if (fullPage) {
        const size = await page.ev('({ w: innerWidth, h: Math.min(document.documentElement.scrollHeight, 6000) })');
        params.clip = { x: 0, y: 0, width: size.w, height: size.h, scale: 1 };
        params.captureBeyondViewport = true;
      }
      const { data } = await s('Page.captureScreenshot', params);
      writeFileSync(file, Buffer.from(data, 'base64'));
    };
    page.close = () => send('Target.closeTarget', { targetId }).catch(() => undefined);
    return page;
  }

  async function close() {
    try { ws.close(); } catch { /* مغلق */ }
    chrome.kill();
    await sleep(300);
    try { rmSync(profile, { recursive: true, force: true }); } catch { /* مؤقت */ }
  }

  return { newPage, close, send };
}
