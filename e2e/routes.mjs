// Every screen, every phone width: renders, no JavaScript or console errors, no broken images,
// no failed API calls, no sideways overflow; time to settle. Signed in as a user and as an admin.
//   npm run demo, then: node e2e/routes.mjs   (writes e2e/results/routes-results.json)
// Read-only: it only opens pages (no forms are submitted).
import { api, check, go, launch, saveResults, session, tabOf, wait } from './lib.mjs';

const PHONES = [320, 360, 375, 390, 412, 430];
const WIDE = [768, 1280];
// ROUTE_WIDTHS=768,1280 re-checks only those widths.
const ONLY = process.env.ROUTE_WIDTHS ? process.env.ROUTE_WIDTHS.split(',').map(Number) : null;
const pick = (ws) => (ONLY ? ws.filter((w) => ONLY.includes(w)) : ws);
const USER = { email: 'user@demo.example', password: 'DemoUser#2026' };
const ADMIN = { email: 'admin@demo.example', password: 'DemoAdmin#2026' };
const first = (r) => (Array.isArray(r.body?.data) ? r.body.data[0] : null);

/** What one page shows: problems found after it settles and every image had a chance to load. */
async function inspect(p) {
  // Scroll to the end and back so lazy images load, then let them finish.
  await p.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += 500) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 60));
    }
    window.scrollTo(0, 0);
  });
  await wait(900);
  return p.evaluate(() => {
    const main = document.querySelector('main') ?? document.body;
    const text = main.innerText.trim();
    const broken = [...document.images]
      .filter((i) => i.getAttribute('loading') !== 'lazy' || i.getBoundingClientRect().top < innerHeight * 3)
      .filter((i) => i.complete && i.naturalWidth === 0 && (i.currentSrc || i.src))
      .map((i) => (i.currentSrc || i.src).replace(location.origin, ''));
    const over = [...document.querySelectorAll('body *')].filter((e) => {
      const r = e.getBoundingClientRect();
      if (!r.width || getComputedStyle(e).position === 'fixed') return false;
      for (let a = e.parentElement; a; a = a.parentElement) {
        const o = getComputedStyle(a).overflowX;
        if (o === 'auto' || o === 'scroll' || o === 'hidden' || o === 'clip') return false;
      }
      return r.right > innerWidth + 1;
    });
    return {
      notFound: /Page not found|404/.test(text.slice(0, 200)),
      blank: text.length < 20,
      broken,
      overflow: document.documentElement.scrollWidth - innerWidth,
      overflowing: over.slice(0, 3).map((e) => `${e.tagName.toLowerCase()}.${String(e.className).split(' ').slice(0, 3).join('.')}`),
      spinnerOnly: /^(Loading|Checking your sign-in)/i.test(text) && text.length < 60,
    };
  });
}

const browser = await launch();
try {
  const u = await session(browser, { ...USER, viewport: { width: 390, height: 844 } });
  await go(u, '/');
  const [biz, offer, event, news, post, listing, hostel, rent] = await Promise.all([
    api(u, 'GET', '/businesses?limit=1'),
    api(u, 'GET', '/offers?limit=1'),
    api(u, 'GET', '/events?limit=1'),
    api(u, 'GET', '/news?limit=1'),
    api(u, 'GET', '/posts?limit=1'),
    api(u, 'GET', '/marketplace/listings?limit=1'),
    api(u, 'GET', '/marketplace/housing?kind=hostel&limit=1'),
    api(u, 'GET', '/marketplace/housing?kind=rent&limit=1'),
  ]).then((rs) => rs.map(first));
  const USER_ROUTES = [
    '/', '/discover', '/explore', '/search?q=biryani', '/campus', '/about', '/suggest',
    '/businesses?kind=service', ...(biz ? [`/businesses/${biz.slug}`] : []),
    '/food', '/food/biryani', '/food/ice-creams-desserts', '/food/fast-foods', '/food/all',
    '/hostels-rents', '/hostels', '/rents', ...(hostel ? [`/marketplace/listing/${hostel.id}`] : []), ...(rent ? [`/marketplace/listing/${rent.id}`] : []),
    '/marketplace', '/marketplace/browse', '/marketplace/category/mobiles', '/marketplace/category/vehicles?subcategory=motorcycles',
    ...(listing ? [`/marketplace/listing/${listing.id}`] : []), '/marketplace/create', '/marketplace/my-listings', '/marketplace/favourites',
    '/community', '/community/new', ...(post ? [`/community/${post.id}`] : []),
    '/news', ...(news ? [`/news/${news.slug}`] : []),
    '/offers', ...(offer ? [`/offers/${offer.id}`] : []),
    '/events', '/events/submit', '/events/submissions', ...(event ? [`/events/${event.slug}`] : []),
    '/saved', '/profile', '/profile/reviews', '/manage', '/manage/new',
  ];
  const ADMIN_ROUTES = ['/admin', '/admin/users', '/admin/roles', '/admin/audit', '/admin/metrics', '/admin/businesses', '/admin/submissions', '/admin/categories', '/admin/event-submissions', '/admin/events', '/admin/news', '/admin/reports', '/admin/moderation', '/admin/marketplace'];

  const timings = [];
  async function sweep(account, routes, widths, label) {
    // One sign-in per account; each width is another tab with the same cookies (sign-ins are rate limited).
    const signedIn = await session(browser, account);
    for (const width of widths) {
      const p = await tabOf(signedIn, { viewport: { width, height: width < 700 ? 800 : 900 } });
      const consoleErrors = [];
      const failed = [];
      p.on('console', (m) => m.type() === 'error' && !/favicon/.test(m.text()) && consoleErrors.push(m.text()));
      p.on('response', (r) => r.url().includes('/api/v1/') && r.status() >= 500 && failed.push(`${r.status()} ${r.url().split('/api/v1')[1]}`));
      p.on('requestfailed', (r) => !/analytics|favicon/.test(r.url()) && r.failure()?.errorText !== 'net::ERR_ABORTED' && failed.push(`${r.failure()?.errorText} ${r.url().replace(/^https?:\/\/[^/]+/, '')}`));
      for (const route of routes) {
        await check(`${label}-${width}`, `${route}`, async () => {
          const pe = p.qa.errors.length;
          const ce = consoleErrors.length;
          const fe = failed.length;
          const t0 = Date.now();
          await go(p, route, 300);
          const ms = Date.now() - t0;
          if (width === 390) timings.push({ route, label, ms });
          const r = await inspect(p);
          const problems = [];
          if (r.notFound) problems.push('Page not found');
          if (r.blank || r.spinnerOnly) problems.push('blank or still loading');
          if (r.broken.length) problems.push(`broken images: ${r.broken.slice(0, 3).join(', ')}`);
          if (r.overflow > 0) problems.push(`sideways overflow ${r.overflow}px (${r.overflowing.join(', ')})`);
          if (p.qa.errors.length > pe) problems.push(`JS error: ${p.qa.errors.slice(pe).join(' | ').slice(0, 200)}`);
          if (consoleErrors.length > ce) problems.push(`console: ${consoleErrors.slice(ce).join(' | ').slice(0, 200)}`);
          if (failed.length > fe) problems.push(`requests failed: ${failed.slice(fe).join(', ').slice(0, 200)}`);
          return problems.length === 0 || problems.join('; ');
        });
      }
      await p.ctx.close();
    }
    await signedIn.ctx.close();
  }
  await sweep(USER, USER_ROUTES, pick([...PHONES, ...WIDE]), 'user');
  await sweep(ADMIN, ADMIN_ROUTES, pick([390, 1280]), 'admin');
  timings.sort((a, b) => b.ms - a.ms);
  const summary = saveResults({ timings }, 'routes-results.json');
  console.log('\nSlowest pages to settle at 390 px (local demo, dev server):', timings.slice(0, 8).map((x) => `${x.route} ${x.ms} ms`).join(', '));
  console.log('SUMMARY', JSON.stringify(summary));
} finally {
  await browser.close();
}
