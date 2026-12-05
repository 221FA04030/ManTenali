// Responsive check: no horizontal overflow at 8 viewports (360-432 phones, tablet, desktop) on the main pages; screenshots of key pages.
//   npm run demo, then: node e2e/responsive.mjs   (run on a freshly started stack: it loads many pages)
import { api, check, go, launch, saveResults, session, shot } from './lib.mjs';

const browser = await launch();
try {
  const anon = await session(browser);
  await go(anon, '/');
  const cats = (await api(anon, 'GET', '/categories?type=business')).body.data;
  const health = cats.find((c) => c.slug === 'health-medical');
  const feat = ['hotels-stay', 'education'].map((slug) => cats.find((c) => c.slug === slug)).filter(Boolean);
  const ad = (await api(anon, 'GET', '/marketplace/listings?limit=1')).body.data?.[0];
  // ───────────────────────── 10. Responsive ─────────────────────────
  const VIEWPORTS = [[360, 800], [375, 812], [390, 844], [393, 852], [412, 915], [432, 960], [768, 1024], [1440, 900]];
  const RPAGES = ['/', '/discover', `/businesses?categoryId=${health.id}`, ...feat.map((c) => `/businesses?categoryId=${c.id}`), '/businesses?kind=service', '/marketplace', ...(ad ? [`/marketplace/listing/${ad.id}`] : []), '/community', '/news', '/offers', '/events', '/search?q=a', '/about', '/login'];
  for (const [w, h] of VIEWPORTS) {
    const p = await session(browser, { viewport: { width: w, height: h } });
    for (const path of RPAGES) {
      await check('responsive', `${w}x${h} ${path.split('?')[0]}: no horizontal overflow`, async () => {
        await go(p, path, 700);
        const o = await p.evaluate(() => {
          const over = [...document.querySelectorAll('body *')].filter((e) => {
            const r = e.getBoundingClientRect();
            if (!r.width) return false;
            let a = e.parentElement;
            while (a) {
              const s = getComputedStyle(a).overflowX;
              if (s === 'auto' || s === 'scroll' || s === 'hidden') return false;
              a = a.parentElement;
            }
            return r.right > window.innerWidth + 1;
          });
          return { scroll: document.documentElement.scrollWidth, inner: window.innerWidth, over: over.slice(0, 3).map((e) => `${e.tagName}.${String(e.className).slice(0, 40)}`) };
        });
        return (o.scroll <= o.inner + 1 && o.over.length === 0) || JSON.stringify(o);
      });
      if (path === '/' || path === '/marketplace' || path.startsWith('/businesses')) await shot(p, `${w}x${h}-${path.split('?')[0].replace(/\W+/g, '_') || 'home'}`);
    }
    await p.ctx.close();
  }

} finally {
  const summary = saveResults({ file: 'responsive' }, 'responsive-results.json');
  console.log('SUMMARY', JSON.stringify(summary));
  await browser.close().catch(() => {});
}
