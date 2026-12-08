// Measured page performance on a throttled phone profile (Chrome DevTools Protocol), cold and repeat visit.
//   Build and serve the production bundle against a running API, then:
//   PERF_BASE=http://localhost:4173 node e2e/perf.mjs          (local production build)
//   PERF_BASE=https://manatenali.vercel.app PERF_LOGIN=0 node e2e/perf.mjs   (live site, signed out)
// Writes e2e/results/perf-results.json. Read-only (opens pages, signs in with the demo account locally).
import { writeFileSync } from 'node:fs';
import { launch, wait } from './lib.mjs';

const BASE = process.env.PERF_BASE ?? 'http://localhost:4173';
const LOGIN = process.env.PERF_LOGIN !== '0';
const RUNS = Number(process.env.PERF_RUNS ?? 3);
// "Slow 4G"-like phone: 1.6 Mbps down, 750 kbps up, 150 ms RTT; CPU 4x slower than this machine.
const NET = { offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 };
const CPU = 4;
const PAGES = (process.env.PERF_PAGES ?? '/,/marketplace,/food,/community,/hostels').split(',');

const vitals = () => {
  window.__v = { lcp: 0, cls: 0, longTasks: 0, tbt: 0 };
  new PerformanceObserver((l) => l.getEntries().forEach((e) => (window.__v.lcp = e.startTime))).observe({ type: 'largest-contentful-paint', buffered: true });
  new PerformanceObserver((l) => l.getEntries().forEach((e) => !e.hadRecentInput && (window.__v.cls += e.value))).observe({ type: 'layout-shift', buffered: true });
  new PerformanceObserver((l) =>
    l.getEntries().forEach((e) => {
      window.__v.longTasks += 1;
      window.__v.tbt += Math.max(0, e.duration - 50);
    }),
  ).observe({ type: 'longtask', buffered: true });
};

/** Stop rather than measure the sign-in screen: a refused sign-in (403 origin, 429 limit) must not pass. */
async function signedIn(page) {
  const me = await page.evaluate(async () => (await fetch('/api/v1/auth/me', { credentials: 'include' })).status);
  if (me !== 200) throw new Error(`perf: sign-in did not work (GET /auth/me ${me}); nothing measured`);
}

async function measure(page, path) {
  const t0 = Date.now();
  await page.goto(`${BASE}${path}`, { waitUntil: 'load', timeout: 90000 });
  const loadMs = Date.now() - t0;
  await page.waitForNetworkIdle({ idleTime: 800, timeout: 60000 }).catch(() => {});
  await wait(500);
  return page.evaluate((loadMs) => {
    const nav = performance.getEntriesByType('navigation')[0];
    const fcp = performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? null;
    const res = performance.getEntriesByType('resource');
    const kb = (f) => Math.round(res.filter(f).reduce((a, r) => a + (r.transferSize || 0), 0) / 1024);
    const isImg = (r) => r.initiatorType === 'img' || /\.(webp|avif|png|jpe?g|svg)(\?|$)/.test(r.name);
    return {
      ttfb: Math.round(nav.responseStart),
      fcp: fcp && Math.round(fcp),
      lcp: Math.round(window.__v.lcp),
      cls: Number(window.__v.cls.toFixed(3)),
      tbt: Math.round(window.__v.tbt),
      longTasks: window.__v.longTasks,
      domContentLoaded: Math.round(nav.domContentLoadedEventEnd),
      load: loadMs,
      requests: res.length,
      jsKB: kb((r) => r.initiatorType === 'script' || /\.js(\?|$)/.test(r.name)),
      cssKB: kb((r) => /\.css(\?|$)/.test(r.name)),
      imgKB: kb(isImg),
      apiKB: kb((r) => r.name.includes('/api/v1/')),
      totalKB: kb(() => true),
      heapMB: performance.memory ? Number((performance.memory.usedJSHeapSize / 1048576).toFixed(1)) : null,
    };
  }, loadMs);
}

const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
const browser = await launch();
const out = { base: BASE, profile: { ...NET, cpuSlowdown: CPU }, runs: RUNS, when: new Date().toISOString(), pages: {} };
try {
  for (const path of PAGES) {
    const cold = [];
    const warm = [];
    for (let i = 0; i < RUNS; i += 1) {
      const ctx = await browser.createBrowserContext();
      const page = await ctx.newPage();
      await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
      if (LOGIN) {
        // Sign in unthrottled (not part of the measurement).
        await page.goto(`${BASE}/login`, { waitUntil: 'networkidle0' });
        await page.type('input[type="email"]', 'user@demo.example');
        await page.type('input[type="password"]', 'DemoUser#2026');
        await Promise.all([page.waitForNavigation({ waitUntil: 'networkidle0' }).catch(() => {}), page.click('form button[type="submit"]')]);
        await signedIn(page);
      }
      const cdp = await page.createCDPSession();
      await cdp.send('Network.enable');
      await cdp.send('Network.clearBrowserCache');
      await page.evaluateOnNewDocument(vitals);
      await cdp.send('Network.emulateNetworkConditions', NET);
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU });
      cold.push(await measure(page, path)); // empty cache: first visit
      warm.push(await measure(page, path)); // repeat visit: cached files, fresh data
      await ctx.close();
    }
    const summarise = (rows) => Object.fromEntries(Object.keys(rows[0]).map((k) => [k, rows[0][k] === null ? null : median(rows.map((r) => r[k]))]));
    out.pages[path] = { cold: summarise(cold), repeat: summarise(warm) };
    console.log(path, 'cold', JSON.stringify(out.pages[path].cold));
    console.log(path, 'repeat', JSON.stringify(out.pages[path].repeat));
  }
  // In-app navigation (client-side route change) from Home, unthrottled network, CPU 4x.
  if (LOGIN) {
    const ctx = await browser.createBrowserContext();
    const page = await ctx.newPage();
    await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    await page.goto(`${BASE}/login`, { waitUntil: 'networkidle0' });
    await page.type('input[type="email"]', 'user@demo.example');
    await page.type('input[type="password"]', 'DemoUser#2026');
    await Promise.all([page.waitForNavigation({ waitUntil: 'networkidle0' }).catch(() => {}), page.click('form button[type="submit"]')]);
    await signedIn(page);
    const cdp = await page.createCDPSession();
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU });
    out.navigation = {};
    for (const to of ['/marketplace', '/food', '/community', '/hostels', '/events', '/offers']) {
      await page.goto(`${BASE}/`, { waitUntil: 'networkidle0' });
      const t = await page.evaluate(async (to) => {
        const start = performance.now();
        window.history.pushState({}, '', to);
        window.dispatchEvent(new PopStateEvent('popstate'));
        // Settled when the new screen's heading is on screen.
        for (let i = 0; i < 200; i += 1) {
          await new Promise((r) => requestAnimationFrame(() => r()));
          const h = document.querySelector('main h1, main h2');
          if (location.pathname === to && h && h.textContent.trim()) return Math.round(performance.now() - start);
        }
        return null;
      }, to);
      out.navigation[to] = t;
    }
    console.log('in-app navigation (ms to first heading):', JSON.stringify(out.navigation));
    await ctx.close();
  }
} finally {
  await browser.close();
}
const file = process.env.PERF_OUT ?? 'perf-results.json';
writeFileSync(new URL(`./results/${file}`, import.meta.url), JSON.stringify(out, null, 2));
console.log('saved', file);
