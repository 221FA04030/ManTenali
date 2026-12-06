// Play Store readiness: the main pages at 15 screen sizes, signed in (the app sits behind a session).
// Checks: still signed in (not bounced to /login), no sideways scrolling, no element sticking out
// past the screen edge, no JavaScript errors. Screenshots of Home and Marketplace per size.
//   npm run demo, then: node e2e/viewports.mjs   (signs in once per account, to stay under the login rate limit)
import { api, check, go, launch, saveResults, session, shot } from './lib.mjs';

const VIEWPORTS = [
  [320, 568], [360, 640], [375, 667], [390, 844], [393, 873], [412, 915], [430, 932], [600, 960],
  [768, 1024], [820, 1180], [1024, 1366], [1280, 720], [1366, 768], [1440, 900], [1920, 1080],
];

async function overflow(p) {
  return p.evaluate(() => {
    const over = [...document.querySelectorAll('body *')].filter((e) => {
      const r = e.getBoundingClientRect();
      if (!r.width || getComputedStyle(e).position === 'fixed') return false;
      for (let a = e.parentElement; a; a = a.parentElement) {
        const s = getComputedStyle(a).overflowX;
        if (s === 'auto' || s === 'scroll' || s === 'hidden' || s === 'clip') return false;
      }
      return r.right > window.innerWidth + 1;
    });
    return { scroll: document.documentElement.scrollWidth, inner: window.innerWidth, over: over.slice(0, 3).map((e) => `${e.tagName}.${String(e.className).slice(0, 50)}`) };
  });
}

async function sweep(p, pages, label) {
  for (const [w, h] of VIEWPORTS) {
    await p.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
    for (const path of pages) {
      await check('viewports', `${label} ${w}x${h} ${path.split('?')[0]}`, async () => {
        p.qa.errors.length = 0;
        await go(p, path, 350);
        if (new URL(p.url()).pathname === '/login') return 'bounced to /login (session lost)';
        const o = await overflow(p);
        if (o.scroll > o.inner + 1 || o.over.length) return JSON.stringify(o);
        return p.qa.errors.length ? `JS errors: ${p.qa.errors.slice(0, 2).join(' | ')}` : true;
      });
      if (path === '/' || path === '/marketplace' || path === '/admin') await shot(p, `vp-${label}-${w}x${h}-${path.replace(/\W+/g, '_') || 'home'}`);
    }
  }
}

const browser = await launch();
try {
  const user = await session(browser, { email: 'user@demo.example', password: 'DemoUser#2026' });
  const me = await api(user, 'GET', '/auth/me');
  if (me.status !== 200) throw new Error(`user login failed (${me.status}); restart the demo if the login limit was hit`);
  const biz = (await api(user, 'GET', '/businesses?limit=1')).body.data?.[0];
  const news = (await api(user, 'GET', '/news?limit=1')).body.data?.[0];
  const pages = [
    '/', '/discover', '/businesses', ...(biz ? [`/businesses/${biz.slug}`] : []), '/marketplace', '/community',
    '/news', ...(news ? [`/news/${news.slug}`] : []), '/offers', '/events', '/search?q=tea', '/profile', '/saved',
  ];
  await sweep(user, pages, 'user');
  await user.ctx.close();

  const admin = await session(browser, { email: 'admin@demo.example', password: 'DemoAdmin#2026' });
  if ((await api(admin, 'GET', '/auth/me')).status !== 200) throw new Error('admin login failed');
  await sweep(admin, ['/admin'], 'admin');
  await admin.ctx.close();
} finally {
  const summary = saveResults({ file: 'viewports' }, 'viewport-results.json');
  console.log('SUMMARY', JSON.stringify(summary));
  await browser.close().catch(() => {});
}
