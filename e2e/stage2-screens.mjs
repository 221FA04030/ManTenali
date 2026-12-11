// Play Store audit, Stage 2: every screen and navigation path, signed in as each role.
//   npm run demo, then: node e2e/stage2-screens.mjs   (writes e2e/results/stage2-results.json + shots)
// Local demo only (throwaway in-memory database). Read-only: opens pages, toggles chips, tabs and menus;
// never submits a form or presses a destructive button.
//   STAGE2_PARTS=A,C  runs only those parts.  STAGE2_WIDTHS=390,1280 limits part A widths.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { api, check, go, launch, record, saveResults, session, shot, tabOf, wait, BASE, OUT } from './lib.mjs';

const ACCOUNTS = {
  user: { email: 'user@demo.example', password: 'DemoUser#2026' },
  owner: { email: 'owner@demo.example', password: 'DemoOwner#2026' },
  admin: { email: 'admin@demo.example', password: 'DemoAdmin#2026' },
};
const PARTS = (process.env.STAGE2_PARTS ?? 'A,B,C,D,E').split(',');
const ONLY_W = process.env.STAGE2_WIDTHS ? process.env.STAGE2_WIDTHS.split(',').map(Number) : null;
const ROLES = process.env.STAGE2_ROLES ? process.env.STAGE2_ROLES.split(',') : null;
const widths = (ws) => (ONLY_W ? ws.filter((w) => ONLY_W.includes(w)) : ws);
const first = (r) => (Array.isArray(r?.body?.data) ? r.body.data[0] : Array.isArray(r?.body?.data?.items) ? r.body.data.items[0] : null);
const DESTRUCTIVE = /delete|remove|log ?out|sign ?out|submit|publish|post|save|send|report|block|suspend|reject|approve|withdraw|archive|restore|feature|cancel event|mark (as )?(sold|rented)|renew|call|whatsapp|share|directions|contact|install/i;

/** What one page shows after it settles (lazy images given a chance to load). */
async function inspect(p) {
  await p.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += 500) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 50));
    }
  });
  await wait(700);
  const bottom = await p.evaluate(() => {
    // At the very bottom: is the last piece of content hidden behind the fixed bottom bar?
    const nav = document.querySelector('nav[aria-label="Main navigation"]');
    const navTop = nav && getComputedStyle(nav).display !== 'none' && nav.getBoundingClientRect().height ? nav.getBoundingClientRect().top : innerHeight;
    // Where each element really ends on screen: cut off by any clipping (overflow) parent.
    const visibleBottom = (e) => {
      let bottom = e.getBoundingClientRect().bottom;
      for (let a = e.parentElement; a; a = a.parentElement) {
        if (getComputedStyle(a).overflow !== 'visible') bottom = Math.min(bottom, a.getBoundingClientRect().bottom);
      }
      return bottom;
    };
    const els = [...(document.querySelector('main') ?? document.body).querySelectorAll('a, button, p, h2, h3, li, img')].filter((e) => {
      const r = e.getBoundingClientRect();
      return r.height > 0 && r.width > 0 && getComputedStyle(e).visibility !== 'hidden' && visibleBottom(e) > r.top;
    });
    const last = els.sort((a, b) => visibleBottom(b) - visibleBottom(a))[0];
    if (!last) return null;
    const r = last.getBoundingClientRect();
    const bottom = visibleBottom(last);
    // Only a problem if it is the end of the page (nothing more to scroll) and the bar covers it.
    const atEnd = Math.ceil(scrollY + innerHeight) >= document.documentElement.scrollHeight - 2;
    return atEnd && bottom > navTop + 2 && r.top < navTop ? `${last.tagName.toLowerCase()} "${(last.innerText || last.alt || '').trim().slice(0, 40)}"` : null;
  });
  await p.evaluate(() => window.scrollTo(0, 0));
  await wait(300);
  const r = await p.evaluate(() => {
    const main = document.querySelector('main') ?? document.body;
    const text = main.innerText.trim();
    const visible = (e) => {
      const b = e.getBoundingClientRect();
      return b.width > 1 && b.height > 1 && getComputedStyle(e).visibility !== 'hidden';
    };
    const broken = [...document.images]
      .filter((i) => i.complete && i.naturalWidth === 0 && (i.currentSrc || i.src) && visible(i))
      .map((i) => (i.currentSrc || i.src).replace(location.origin, '').slice(0, 80));
    const over = [...document.querySelectorAll('body *')].filter((e) => {
      const b = e.getBoundingClientRect();
      if (!b.width || getComputedStyle(e).position === 'fixed') return false;
      for (let a = e.parentElement; a; a = a.parentElement) {
        const o = getComputedStyle(a).overflowX;
        if (o === 'auto' || o === 'scroll' || o === 'hidden' || o === 'clip') return false;
      }
      return b.right > innerWidth + 1;
    });
    const name = (e) => (e.getAttribute('aria-label') || e.innerText || e.getAttribute('title') || e.querySelector('img[alt]')?.alt || (e.getAttribute('aria-labelledby') && document.getElementById(e.getAttribute('aria-labelledby'))?.innerText) || '').trim();
    const controls = [...document.querySelectorAll('a[href], button, [role="button"], input:not([type="hidden"]), select, textarea')].filter(visible);
    const unnamed = controls
      .filter((e) => (e.tagName === 'A' || e.tagName === 'BUTTON' || e.getAttribute('role') === 'button') && !name(e))
      .map((e) => `${e.tagName.toLowerCase()}${e.getAttribute('href') ? `[${e.getAttribute('href')}]` : ''}.${String(e.className).split(' ').slice(0, 2).join('.')}`);
    const unlabeled = controls
      .filter((e) => ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.tagName) && !e.labels?.length && !e.getAttribute('aria-label') && !e.getAttribute('aria-labelledby') && !e.closest('label'))
      .map((e) => `${e.tagName.toLowerCase()}[${e.type ?? ''}]`);
    // Clipped text: a heading or button whose words are cut off without an ellipsis or line clamp.
    const clipped = [...document.querySelectorAll('h1, h2, h3, button, a')]
      .filter(visible)
      .filter((e) => {
        const cs = getComputedStyle(e);
        if (cs.textOverflow === 'ellipsis' || cs.webkitLineClamp !== 'none' || cs.overflow === 'visible') return false;
        return e.scrollWidth > e.clientWidth + 2 && e.innerText.trim().length > 0 && !e.querySelector('*[class*="truncate"]');
      })
      .map((e) => `${e.tagName.toLowerCase()} "${e.innerText.trim().slice(0, 30)}"`);
    // Overlap: two visible buttons/links whose boxes overlap a lot (one sitting on top of another).
    const hits = controls.filter((e) => e.tagName === 'A' || e.tagName === 'BUTTON').map((e) => [e, e.getBoundingClientRect()]);
    const overlaps = [];
    for (let i = 0; i < hits.length && overlaps.length < 3; i += 1) {
      for (let j = i + 1; j < hits.length; j += 1) {
        const [a, ra] = hits[i];
        const [b, rb] = hits[j];
        if (a.contains(b) || b.contains(a)) continue;
        const layered = (e) => { for (let x = e, n = 0; x && n < 4; x = x.parentElement, n += 1) { const ps = getComputedStyle(x).position; if (ps === 'absolute' || ps === 'fixed' || ps === 'sticky') return true; } return false; };
        if (layered(a) || layered(b)) continue;
        if (getComputedStyle(a).display === 'inline' || getComputedStyle(b).display === 'inline') continue;
        if (a.closest('[aria-hidden="true"]') || b.closest('[aria-hidden="true"]')) continue;
        const w = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left);
        const h = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
        if (w > 8 && h > 8 && w * h > 0.3 * Math.min(ra.width * ra.height, rb.width * rb.height)) overlaps.push(`"${name(a).slice(0, 20)}" × "${name(b).slice(0, 20)}"`);
      }
    }
    const small = [...new Set(controls.filter((e) => {
      if (!(e.tagName === 'A' || e.tagName === 'BUTTON')) return false;
      if (e.closest('p, li > p') && e.tagName === 'A' && getComputedStyle(e).display === 'inline') return false; // links inside sentences
      const b = e.getBoundingClientRect();
      return b.height < 24 || b.width < 24;
    }).map((e) => `${name(e).slice(0, 25) || e.tagName} ${Math.round(e.getBoundingClientRect().width)}x${Math.round(e.getBoundingClientRect().height)}`))];
    return {
      notFound: /Page not found/.test(text.slice(0, 300)),
      notAllowed: /Not allowed/.test(text.slice(0, 300)),
      blank: text.length < 20,
      spinnerOnly: /^(Loading|Checking your sign-in)/i.test(text) && text.length < 60,
      errorState: !!document.querySelector('main [role="alert"]') && /Try again|Something went wrong|couldn.t/i.test(text),
      h1: !!document.querySelector('h1'),
      title: document.title,
      broken,
      overflow: document.documentElement.scrollWidth - innerWidth,
      overflowing: over.slice(0, 3).map((e) => `${e.tagName.toLowerCase()}.${String(e.className).split(' ').slice(0, 3).join('.')}`),
      unnamed: [...new Set(unnamed)].slice(0, 4),
      unlabeled: [...new Set(unlabeled)].slice(0, 4),
      clipped: [...new Set(clipped)].slice(0, 4),
      overlaps,
      small,
      links: [...document.querySelectorAll('a[href^="/"]')].map((a) => a.getAttribute('href')),
      path: location.pathname + location.search,
    };
  });
  return { ...r, coveredByNav: bottom };
}

function attach(p) {
  const consoleErrors = [];
  const failed = [];
  p.on('console', (m) => m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text()) && consoleErrors.push(m.text()));
  const client4xx = [];
  p.on('response', (r) => r.url().includes('/api/v1/') && r.status() >= 500 && failed.push(`${r.status()} ${r.url().split('/api/v1')[1]}`));
  p.on('response', (r) => r.url().includes('/api/v1/') && r.status() >= 400 && r.status() < 500 && client4xx.push(`${r.status()} ${r.url().split('/api/v1')[1]}`));
  p.on('requestfailed', (r) => !/analytics|favicon/.test(r.url()) && r.failure()?.errorText !== 'net::ERR_ABORTED' && failed.push(`${r.failure()?.errorText} ${r.url().replace(/^https?:\/\/[^/]+/, '').slice(0, 80)}`));
  p.s2 = { consoleErrors, failed, client4xx };
  return p;
}

/** Open one route and judge it. `expect`: 'page' (default), 'notAllowed', 'notFound', 'redirect:<path>'. */
async function judge(p, route, { expect = 'page' } = {}) {
  const pe = p.qa.errors.length;
  const ce = p.s2.consoleErrors.length;
  const fe = p.s2.failed.length;
  const c4 = p.s2.client4xx.length;
  const t0 = Date.now();
  await go(p, route, 300);
  const ms = Date.now() - t0;
  const r = await inspect(p);
  const problems = [];
  const warnings = [];
  if (expect === 'page') {
    if (r.notFound) problems.push('Page not found');
    if (r.notAllowed) problems.push('Not allowed');
    if (r.path.startsWith('/login')) problems.push('bounced to login');
    if (r.blank || r.spinnerOnly) problems.push('blank or still loading');
    if (r.errorState) {
      const what = await p.evaluate(() => [...document.querySelectorAll('main [role="alert"]')].map((x) => x.innerText.replace(/\s+/g, ' ').slice(0, 80)).join(' | '));
      problems.push(`shows an error state: "${what}"; 4xx since load: ${p.s2.client4xx.slice(c4).join(', ') || 'none'}`);
    }
    if (!r.h1) warnings.push('no h1');
  } else if (expect === 'notAllowed' && !r.notAllowed) problems.push(`expected "Not allowed", got ${r.path}`);
  else if (expect === 'notFound' && !r.notFound) problems.push('expected Page not found');
  else if (expect.startsWith('redirect:') && !r.path.startsWith(expect.slice(9))) problems.push(`expected redirect to ${expect.slice(9)}, at ${r.path}`);
  if (r.broken.length) problems.push(`broken images: ${r.broken.slice(0, 3).join(', ')}`);
  if (r.overflow > 0) problems.push(`sideways overflow ${r.overflow}px (${r.overflowing.join(', ')})`);
  if (r.coveredByNav) problems.push(`last content hidden behind bottom bar: ${r.coveredByNav}`);
  if (r.overlaps.length) problems.push(`overlapping controls: ${r.overlaps.join('; ')}`);
  if (r.clipped.length) problems.push(`clipped text: ${r.clipped.join('; ')}`);
  if (r.unnamed.length) problems.push(`controls without a name: ${r.unnamed.join(', ')}`);
  if (r.unlabeled.length) problems.push(`inputs without a label: ${r.unlabeled.join(', ')}`);
  if (p.qa.errors.length > pe) problems.push(`JS error: ${p.qa.errors.slice(pe).join(' | ').slice(0, 200)}`);
  if (p.s2.consoleErrors.length > ce) problems.push(`console error: ${p.s2.consoleErrors.slice(ce).join(' | ').slice(0, 200)}`);
  if (p.s2.failed.length > fe) problems.push(`requests failed: ${p.s2.failed.slice(fe).join(', ').slice(0, 200)}`);
  return { problems, warnings, r, ms };
}

const allLinks = new Map(); // href pattern -> first page it was seen on
const pattern = (href) => href.replace(/[0-9a-f]{24}/g, ':id').split('#')[0];
const timings = [];
const extra = { warnings: [], smallTargets: {} };

const browser = await launch();
try {
  const signed = {};
  for (const [role, acc] of Object.entries(ACCOUNTS)) signed[role] = attach(await session(browser, { ...acc, viewport: { width: 390, height: 844 } }));
  const u = signed.user;
  const o = signed.owner;
  const a = signed.admin;
  await go(u, '/');

  // Real records to open (from the demo database).
  const [biz, offer, event, post, listing, rentBike, rentCar, myPosts, myListings, mySubs] = await Promise.all([
    api(u, 'GET', '/businesses?limit=1&kind=service'),
    api(u, 'GET', '/offers?limit=1'),
    api(u, 'GET', '/events?limit=1'),
    api(u, 'GET', '/posts?limit=1'),
    api(u, 'GET', '/marketplace/listings?limit=1'),
    api(u, 'GET', '/marketplace/listings?limit=1&category=vehicles&listingType=rent&subcategory=motorcycles'),
    api(u, 'GET', '/marketplace/listings?limit=1&category=vehicles&listingType=rent&subcategory=cars'),
    api(u, 'GET', '/posts/mine'),
    api(u, 'GET', '/marketplace/mine'),
    api(u, 'GET', '/events/submissions/mine'),
  ]).then((rs) => rs.map(first));
  const foodBiz = first(await api(u, 'GET', '/businesses?limit=1&kind=food'));
  await go(o, '/');
  const ownBiz = ((await api(o, 'GET', '/businesses/mine')).body?.data ?? []).find((b) => b.status === 'published');
  const ownOffer = ownBiz ? first(await api(o, 'GET', `/offers/mine?businessId=${ownBiz.id}`)) : null;
  await go(a, '/admin');
  const [aUser, aBiz, aSub, aEventSub, aEvent, aAd] = await Promise.all([
    api(a, 'GET', '/admin/users?limit=1'),
    api(a, 'GET', '/admin/businesses?limit=1'),
    api(a, 'GET', '/admin/submissions?limit=1&status=pending'),
    api(a, 'GET', '/admin/event-submissions?limit=1&status=pending_review'),
    api(a, 'GET', '/admin/events?limit=1'),
    api(a, 'GET', '/admin/marketplace?status=active&limit=1'),
  ]).then((rs) => rs.map(first));
  const missing = Object.entries({ biz, foodBiz, offer, event, post, listing, myPosts, myListings, mySubs, ownBiz, ownOffer, aUser, aBiz, aSub, aEventSub, aEvent, aAd, rentBike, rentCar })
    .filter(([, v]) => !v)
    .map(([k]) => k);
  if (missing.length) console.log('No demo record for:', missing.join(', '), '(those routes are BLOCKED)');
  const blocked = (name) => record('A-routes', name, 'BLOCKED', 'no demo record to open');

  const opt = (v, path) => (v ? [path] : []);
  const USER_ROUTES = [
    '/', '/discover', '/search', '/search?q=biryani', '/search?q=zzzxqq', '/suggest', '/about',
    '/businesses?kind=service', ...opt(biz, `/businesses/${biz?.slug}`), ...opt(foodBiz, `/businesses/${foodBiz?.slug}`),
    '/food', '/food/biryani', '/food/all',
    '/offers', ...opt(offer, `/offers/${offer?.id}`),
    '/events', ...opt(event, `/events/${event?.slug}`), '/events/submit', '/events/submissions', ...opt(mySubs, `/events/submissions/${mySubs?.id}`),
    '/community', '/community/new', ...opt(post, `/community/${post?.id}`), ...opt(myPosts, `/community/${myPosts?.id}/edit`),
    '/hostels-rents', '/hostels', '/rents',
    '/vehicle-rentals', '/bike-rentals', '/bike-rentals?type=scooters', '/car-rentals', ...opt(rentBike, `/marketplace/listing/${rentBike?.id}`), ...opt(rentCar, `/marketplace/listing/${rentCar?.id}`),
    '/marketplace', '/marketplace/browse', '/marketplace/category/mobiles', '/marketplace/category/vehicles', ...opt(listing, `/marketplace/listing/${listing?.id}`),
    '/marketplace/create', ...opt(myListings, `/marketplace/listing/${myListings?.id}/edit`), '/marketplace/my-listings', '/marketplace/favourites',
    '/saved', '/profile', '/profile/reviews', '/manage', '/manage/new',
  ];
  const OWNER_ROUTES = ['/manage', ...opt(ownBiz, `/manage/businesses/${ownBiz?.id}`), ...opt(ownBiz, `/manage/businesses/${ownBiz?.id}/offers`), ...opt(ownBiz, `/manage/businesses/${ownBiz?.id}/offers/new`), ...opt(ownOffer, `/manage/offers/${ownOffer?.id}/edit`)];
  const ADMIN_ROUTES = [
    '/admin', '/admin/users', '/admin/users?status=blocked', ...opt(aUser, `/admin/users/${aUser?.id}`), '/admin/roles', '/admin/audit', '/admin/audit?view=moderation', '/admin/metrics',
    '/admin/businesses', '/admin/businesses/new', ...opt(aBiz, `/admin/businesses/${aBiz?.slug}/edit`), '/admin/submissions', ...opt(aSub, `/admin/submissions/${aSub?.id}`), '/admin/categories',
    '/admin/event-submissions', ...opt(aEventSub, `/admin/event-submissions/${aEventSub?.id}`), '/admin/events', '/admin/events/new', ...opt(aEvent, `/admin/events/${aEvent?.id}/edit`),
    '/admin/reports', '/admin/moderation', '/admin/moderation?type=post', '/admin/moderation?type=offer', '/admin/marketplace', '/admin/marketplace?view=housing', '/admin/marketplace?view=vehicleRentals', ...opt(aAd, `/admin/marketplace/${aAd?.id}/edit`),
  ];
  for (const [k, label] of [['mySubs', '/events/submissions/:id'], ['myPosts', '/community/:id/edit'], ['ownOffer', '/manage/offers/:id/edit'], ['aSub', '/admin/submissions/:id'], ['aEventSub', '/admin/event-submissions/:id']]) {
    if (missing.includes(k)) blocked(label);
  }

  /* ------------------------------ A. every route ------------------------------ */
  if (PARTS.includes('A')) {
    const sweep = async (role, routes, ws) => {
      if (ROLES && !ROLES.includes(role)) return;
      for (const width of ws) {
        // A fresh sign-in per width: the API limits requests per session (600 / 15 min), as for separate real users.
        const p = attach(await session(browser, { ...ACCOUNTS[role], viewport: { width, height: width < 700 ? 800 : 900 } }));
        for (const route of routes) {
          await check(`A-${role}-${width}`, route, async () => {
            const { problems, warnings, r, ms } = await judge(p, route);
            if (width === 390) {
              timings.push({ role, route, ms });
              for (const l of r.links) if (!allLinks.has(pattern(l))) allLinks.set(pattern(l), { href: l, from: route, role });
              extra.smallTargets[`${role} ${route}`] = r.small;
              if (warnings.length) extra.warnings.push(`${role} ${route}: ${warnings.join(', ')}`);
              await shot(p, `s2-${role}-${route.replace(/[^a-z0-9]+/gi, '_').slice(0, 60) || 'home'}`);
            }
            return problems.length === 0 || problems.join('; ');
          });
        }
        await p.ctx.close();
      }
    };
    await sweep('user', USER_ROUTES, widths([320, 360, 390, 412, 768, 1280]));
    await sweep('owner', OWNER_ROUTES, widths([360, 390, 1280]));
    await sweep('admin', ADMIN_ROUTES, widths([390, 768, 1280]));
    // Keep the links found at 390 px (merged across runs) so part B can run on its own, in slices.
    const file = new URL('s2-links.json', OUT);
    const old = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : [];
    for (const l of old) if (!allLinks.has(pattern(l.href))) allLinks.set(pattern(l.href), l);
    if (allLinks.size) writeFileSync(file, JSON.stringify([...allLinks.values()], null, 1));
  }

  const refresh = async () => {
    for (const role of Object.keys(ACCOUNTS)) {
      await signed[role].ctx.close().catch(() => {});
      signed[role] = attach(await session(browser, { ...ACCOUNTS[role], viewport: { width: 390, height: 844 } }));
    }
  };

  /* --------------------- B. every internal link found on the pages --------------------- */
  if (PARTS.includes('B')) {
    await refresh();
    const seen = new Set([...USER_ROUTES, ...OWNER_ROUTES, ...ADMIN_ROUTES].map(pattern));
    const file = new URL('s2-links.json', OUT);
    if (!allLinks.size && existsSync(file)) for (const l of JSON.parse(readFileSync(file, 'utf8'))) allLinks.set(pattern(l.href), l);
    const [from, to] = (process.env.STAGE2_SLICE ?? '0:9999').split(':').map(Number);
    const todo = [...allLinks.values()].filter((l) => !seen.has(pattern(l.href))).sort((x, y) => x.href.localeCompare(y.href)).slice(from, to);
    console.log(`B: ${allLinks.size} distinct link targets, ${todo.length} not already covered`);
    for (const l of todo) {
      const p = signed[l.role];
      await check('B-links', `${l.href} (from ${l.from})`, async () => {
        const { problems } = await judge(p, l.href);
        return problems.length === 0 || problems.join('; ');
      });
    }
  }

  /* ------------------------------ C. navigation ------------------------------ */
  if (PARTS.includes('C')) {
    await refresh();
    const [u, o, a] = [signed.user, signed.owner, signed.admin];
    const p = u;
    const where = () => p.evaluate(() => location.pathname + location.search);
    const clickSel = async (sel) => {
      await p.waitForSelector(sel, { visible: true, timeout: 8000 });
      await Promise.all([p.waitForNetworkIdle({ idleTime: 400 }).catch(() => {}), p.click(sel)]);
      await wait(500);
    };
    const nav = 'nav[aria-label="Main navigation"]';
    await check('C-nav', 'bottom bar: 5 tabs, each opens its page and is marked current', async () => {
      await go(p, '/');
      const tabs = await p.$$eval(`${nav} a`, (as) => as.map((x) => [x.innerText.trim() || x.getAttribute('aria-label'), x.getAttribute('href')]));
      const bad = [];
      for (const [, href] of tabs) {
        await clickSel(`${nav} a[href="${href}"]`);
        const at = await where();
        const current = await p.$eval(`${nav} a[href="${href}"]`, (x) => x.getAttribute('aria-current'));
        if (!at.startsWith(href) || current !== 'page') bad.push(`${href} -> ${at} current=${current}`);
      }
      return (tabs.length === 5 && bad.length === 0) || `tabs ${JSON.stringify(tabs)}; ${bad.join(', ')}`;
    });
    await check('C-nav', 'browser back walks the history (Home -> Events -> event -> back -> back)', async () => {
      await go(p, '/');
      await clickSel('main a[href="/events"]');
      await clickSel('main a[href^="/events/"]:not([href="/events/submit"]):not([href^="/events/submissions"])');
      const detail = await where();
      await p.goBack({ waitUntil: 'networkidle0' });
      const back1 = await where();
      await p.goBack({ waitUntil: 'networkidle0' });
      const back2 = await where();
      return (detail.startsWith('/events/') && back1 === '/events' && back2 === '/') || `${detail} -> ${back1} -> ${back2}`;
    });
    await check('C-nav', 'in-app back button returns to the previous screen', async () => {
      await go(p, '/marketplace');
      await clickSel('main a[href^="/marketplace/category/"]');
      const cat = await where();
      await clickSel('button[aria-label="Go back"]');
      const at = await where();
      return (cat.startsWith('/marketplace/category/') && at === '/marketplace') || `${cat} -> back -> ${at}`;
    });
    await check('C-nav', 'in-app back on a page opened directly (no history) goes Home, not out of the app', async () => {
      const t = attach(await tabOf(u));
      await go(t, '/offers');
      await t.click('button[aria-label="Go back"]');
      await wait(800);
      const at = await t.evaluate(() => location.pathname);
      await t.ctx.close();
      return at === '/' || `went to ${at}`;
    });
    await check('C-nav', 'menu: opens, every link opens a real page, closes with Escape', async () => {
      await go(p, '/');
      await clickSel('button[aria-label="Open menu"]');
      const links = await p.$$eval('[role="dialog"] a[href^="/"]', (as) => [...new Set(as.map((x) => x.getAttribute('href')))]);
      await p.keyboard.press('Escape');
      await wait(400);
      const closed = !(await p.$('[role="dialog"]'));
      const bad = [];
      for (const href of links) {
        const { problems } = await judge(p, href);
        if (problems.length) bad.push(`${href}: ${problems.join(', ')}`);
      }
      return (links.length > 5 && closed && bad.length === 0) || `links ${links.length}, closed ${closed}; ${bad.join(' | ')}`;
    });
    await check('C-nav', 'Home shortcuts: each opens its feature; More opens the rest', async () => {
      await go(p, '/');
      const hrefs = await p.$$eval('section[aria-label="Browse categories"] a[href^="/"]', (as) => as.map((x) => x.getAttribute('href')));
      const bad = [];
      for (const href of hrefs) {
        const { problems } = await judge(p, href);
        if (problems.length) bad.push(`${href}: ${problems.join(', ')}`);
      }
      await go(p, '/');
      const moreBtn = await p.$('section[aria-label="Browse categories"] button');
      let more = [];
      if (moreBtn) {
        await moreBtn.click();
        await wait(600);
        more = await p.$$eval('[role="dialog"] a[href^="/"]', (as) => as.map((x) => x.getAttribute('href')));
        await p.keyboard.press('Escape');
        for (const href of more) {
          const { problems } = await judge(p, href);
          if (problems.length) bad.push(`${href}: ${problems.join(', ')}`);
        }
      }
      return (hrefs.length >= 7 && bad.length === 0) || `shortcuts ${hrefs.length}, more ${more.length}; ${bad.join(' | ')}`;
    });
    await check('C-nav', 'unknown address shows Page not found with a way home', async () => {
      const { problems } = await judge(p, '/no-such-page', { expect: 'notFound' });
      const home = await p.$('main a[href="/"]');
      return (problems.length === 0 && !!home) || `${problems.join(', ')} home link ${!!home}`;
    });
    await check('C-nav', 'a regular user opening /admin sees Not allowed', async () => (await judge(p, '/admin', { expect: 'notAllowed' })).problems.join('; ') || true);
    await check('C-nav', 'an owner opening /admin/users sees Not allowed', async () => (await judge(o, '/admin/users', { expect: 'notAllowed' })).problems.join('; ') || true);
    await check('C-nav', 'a regular user opening another owner\'s manage page cannot manage it', async () => {
      if (!ownBiz) return 'BLOCKED';
      await go(p, `/manage/businesses/${ownBiz.id}`);
      const t = await p.evaluate(() => document.querySelector('main')?.innerText ?? '');
      return /not found|not allowed|isn.t yours|can.t/i.test(t) || `shows: ${t.slice(0, 120)}`;
    });
    // Deep links while signed out: sent to sign in, then straight to the page asked for.
    await check('C-deeplink', 'signed out: a deep link asks to sign in, then opens that page', async () => {
      const anon = attach(await session(browser));
      const target = listing ? `/marketplace/listing/${listing.id}` : '/events';
      await go(anon, target);
      const atLogin = await anon.evaluate(() => location.pathname + location.search);
      await anon.type('input[type="email"]', ACCOUNTS.user.email);
      await anon.type('input[type="password"]', ACCOUNTS.user.password);
      await Promise.all([anon.waitForNavigation({ waitUntil: 'networkidle0' }).catch(() => {}), anon.click('form button[type="submit"]')]);
      await wait(800);
      const after = await anon.evaluate(() => location.pathname);
      await anon.ctx.close();
      return (atLogin.startsWith('/login') && after === target) || `${atLogin} -> ${after}`;
    });
    await check('C-deeplink', 'signed in: every detail link opens directly in a new tab', async () => {
      const bad = [];
      for (const path of [biz && `/businesses/${biz.slug}`, offer && `/offers/${offer.id}`, event && `/events/${event.slug}`, post && `/community/${post.id}`, listing && `/marketplace/listing/${listing.id}`].filter(Boolean)) {
        const t = attach(await tabOf(u));
        const { problems } = await judge(t, path);
        if (problems.length) bad.push(`${path}: ${problems.join(', ')}`);
        await t.ctx.close();
      }
      return bad.length === 0 || bad.join(' | ');
    });
    await check('C-deeplink', 'a deleted or missing record shows a clear not-found message, not a blank page', async () => {
      const bad = [];
      for (const path of ['/marketplace/listing/000000000000000000000000', '/community/000000000000000000000000', '/offers/000000000000000000000000', '/events/no-such-event', '/businesses/no-such-place']) {
        await go(p, path, 500);
        const t = await p.evaluate(() => (document.querySelector('main') ?? document.body).innerText.trim());
        if (t.length < 20 || !/not found|not available|no longer|doesn.t exist|isn.t available|removed|couldn.t find/i.test(t)) bad.push(`${path}: "${t.slice(0, 80)}"`);
      }
      return bad.length === 0 || bad.join(' | ');
    });
    await check('C-nav', 'admin console: sidebar links each open their screen; "back to app" returns to the app', async () => {
      await go(a, '/admin');
      const links = await a.$$eval('nav[aria-label="Admin navigation"] a[href^="/"]', (as) => [...new Set(as.map((x) => x.getAttribute('href')))]);
      const bad = [];
      for (const href of links) {
        const { problems } = await judge(a, href);
        if (problems.length) bad.push(`${href}: ${problems.join(', ')}`);
      }
      return (links.length >= 15 && bad.length === 0) || `links ${links.length}; ${bad.join(' | ')}`;
    });
    await check('C-nav', 'Android back (window.__mvBack, asked first by the app) closes an open menu/dialog and stays on the page', async () => {
      await go(p, '/');
      await clickSel('button[aria-label="Open menu"]');
      const before = await where();
      const handled = await p.evaluate(() => window.__mvBack?.());
      await wait(600);
      const open = !!(await p.$('[role="dialog"]'));
      const nothingLeft = await p.evaluate(() => window.__mvBack?.());
      const at = await where();
      return (handled === true && !open && at === before && nothingLeft === false) || `handled ${handled}, dialog open ${open}, at ${at} (was ${before}), second call ${nothingLeft}`;
    });
  }

  /* ------------------- D. loading, error, offline and empty states ------------------- */
  if (PARTS.includes('D')) {
    await refresh();
    const u = signed.user;
    const PAGES = ['/', '/events', '/offers', '/community', '/marketplace', '/marketplace/category/mobiles', '/bike-rentals', '/hostels', '/businesses?kind=service', '/search?q=biryani', '/profile', '/saved'];
    // Slow network: content is replaced by placeholders, never a blank screen.
    const slow = attach(await tabOf(u));
    await slow.setRequestInterception(true);
    let delay = true;
    slow.on('request', (r) => {
      if (delay && r.url().includes('/api/v1/') && !r.url().includes('/auth/me')) setTimeout(() => r.continue().catch(() => {}), 2500);
      else r.continue().catch(() => {});
    });
    for (const path of PAGES) {
      await check('D-loading', `${path}: shows a loading placeholder while data is slow`, async () => {
        await slow.goto(`${BASE}${path}`, { waitUntil: 'domcontentloaded' });
        await wait(900);
        const s = await slow.evaluate(() => {
          const main = document.querySelector('main') ?? document.body;
          return {
            busy: !!document.querySelector('[aria-busy="true"], .animate-pulse, [role="progressbar"], [role="status"]'),
            text: main.innerText.trim().length,
          };
        });
        await shot(slow, `s2-loading-${path.replace(/[^a-z0-9]+/gi, '_') || 'home'}`);
        await slow.waitForNetworkIdle({ idleTime: 500, timeout: 15000 }).catch(() => {});
        return s.busy || s.text > 40 || `no placeholder (busy ${s.busy}, text ${s.text})`;
      });
    }
    delay = false;
    await slow.ctx.close();

    // Server errors: a message with Try again; Try again recovers once the server answers.
    const err = attach(await tabOf(u));
    await err.setRequestInterception(true);
    let failing = true;
    err.on('request', (r) => {
      const url = r.url();
      if (failing && url.includes('/api/v1/') && !url.includes('/auth/me') && !url.includes('/analytics') && r.method() === 'GET') {
        r.respond({ status: 503, contentType: 'application/json', body: JSON.stringify({ success: false, error: { code: 'UNAVAILABLE', message: 'Service unavailable' } }) }).catch(() => {});
      } else r.continue().catch(() => {});
    });
    for (const path of PAGES) {
      await check('D-error', `${path}: server down -> clear message with Try again; recovers`, async () => {
        failing = true;
        await err.goto(`${BASE}${path}`, { waitUntil: 'networkidle0' });
        await wait(4500); // the app retries quietly first
        const s = await err.evaluate(() => {
          const main = document.querySelector('main') ?? document.body;
          const retry = [...main.querySelectorAll('button')].find((b) => /try again|retry/i.test(b.innerText));
          return { text: main.innerText.trim(), retry: !!retry };
        });
        await shot(err, `s2-error-${path.replace(/[^a-z0-9]+/gi, '_') || 'home'}`);
        if (s.text.length < 20) return 'blank page when the server fails';
        if (!s.retry) {
          // Pages that need no data from the failing calls may still look fine; say what shows.
          return /couldn.t|went wrong|unavailable|try again/i.test(s.text) ? 'message but no Try again button' : `no error message or retry (shows: ${s.text.slice(0, 80).replace(/\n/g, ' ')})`;
        }
        failing = false;
        await err.evaluate(() => [...(document.querySelector('main') ?? document.body).querySelectorAll('button')].find((b) => /try again|retry/i.test(b.innerText)).click());
        await err.waitForNetworkIdle({ idleTime: 500, timeout: 15000 }).catch(() => {});
        await wait(800);
        const after = await err.evaluate(() => !!(document.querySelector('main') ?? document.body).querySelector('[role="alert"]') && /try again/i.test(document.body.innerText));
        return !after || 'still shows the error after Try again';
      });
    }
    failing = false;
    await err.ctx.close();

    await check('D-ratelimit', 'session check refused with 429: a clear message with Try again (not a blank screen or endless spinner)', async () => {
      const t = attach(await tabOf(u));
      await t.setRequestInterception(true);
      t.on('request', (r) => (r.url().includes('/api/v1/auth/me') ? r.respond({ status: 429, contentType: 'application/json', body: JSON.stringify({ success: false, error: { code: 'RATE_LIMITED', message: 'Too many requests. Please slow down.' } }) }) : r.continue()).catch(() => {}));
      const me = [];
      t.on('request', (r) => r.url().includes('/api/v1/auth/me') && me.push(Date.now()));
      await t.goto(`${BASE}/marketplace`, { waitUntil: 'domcontentloaded' });
      await wait(9000);
      const s = await t.evaluate(() => ({ text: document.body.innerText.trim(), retry: [...document.querySelectorAll('button')].some((b) => /try again|retry/i.test(b.innerText)), path: location.pathname }));
      await shot(t, 's2-ratelimited-session');
      const calls = me.length;
      await t.ctx.close();
      if (s.path.startsWith('/login')) return 'sent to the login screen although the session may be valid';
      if (!s.retry) return `no Try again (shows: ${s.text.slice(0, 100).replace(/\n/g, ' ')})`;
      return calls <= 4 || `asked the server ${calls} times in 9 s while rate limited`;
    });
    await check('D-offline', 'going offline shows a notice; coming back hides it', async () => {
      const t = attach(await tabOf(u));
      await go(t, '/marketplace');
      await t.setOfflineMode(true);
      await wait(1200);
      const off = await t.evaluate(() => document.body.innerText);
      await shot(t, 's2-offline');
      await t.setOfflineMode(false);
      await wait(2500);
      const on = await t.evaluate(() => document.body.innerText);
      await t.ctx.close();
      const said = /offline|no internet|connection/i;
      return (said.test(off) && !said.test(on.slice(0, 400))) || `offline notice shown: ${said.test(off)}; gone after: ${!said.test(on.slice(0, 400))}`;
    });
    for (const [path, words, role] of [
      ['/search?q=zzzxqq', /no results|nothing found|no matches|couldn.t find/i],
      ['/hostels', /no hostels|nothing|be the first|list your/i],
      ['/marketplace/category/mobiles?q=zzzxqq', /no ads|no results|nothing/i],
      ['/events/submissions', /no submissions|haven.t|nothing|submit/i],
      ['/profile/reviews', /no reviews|haven.t|nothing|write/i, 'owner'], // the demo owner has written no reviews
    ]) {
      await check('D-empty', `${path}: a clear empty message (not a blank area)`, async () => {
        const who = signed[role ?? 'user'];
        await go(who, path, 600);
        const t = await who.evaluate(() => (document.querySelector('main') ?? document.body).innerText);
        return words.test(t) || `shows: ${t.slice(0, 120).replace(/\n/g, ' ')}`;
      });
    }
  }

  /* --------- E. every safe interactive control: chips, tabs, toggles, menus, carousels --------- */
  if (PARTS.includes('E')) {
    await refresh();
    const pages = [...USER_ROUTES.filter((r) => !/create|new|edit|submit|suggest/.test(r)).map((r) => ['user', r]), ...ADMIN_ROUTES.filter((r) => !/new|edit/.test(r)).map((r) => ['admin', r])];
    let clicked = 0;
    let blockedWrites = 0;
    // Safe by construction: every write request is blocked at the browser, so no button pressed
    // here can change data whatever its label (an earlier run hid businesses through "Hide").
    for (const role of ['user', 'admin']) {
      await signed[role].setRequestInterception(true);
      signed[role].on('request', (r) => {
        if (r.isInterceptResolutionHandled()) return;
        if (r.method() !== 'GET' && r.url().includes('/api/v1/') && !r.url().includes('/analytics')) {
          blockedWrites += 1;
          r.abort('blockedbyclient').catch(() => {});
        } else r.continue().catch(() => {});
      });
    }
    const [eFrom, eTo] = (process.env.STAGE2_ESLICE ?? '0:9999').split(':').map(Number);
    for (const [role, route] of pages.slice(eFrom, eTo)) {
      const p = signed[role];
      await check('E-controls', `${role} ${route}: every safe control responds without errors`, async () => {
        await go(p, route, 500);
        const targets = await p.evaluate((destructive) => {
          const rx = new RegExp(destructive, 'i');
          const vis = (e) => {
            const b = e.getBoundingClientRect();
            return b.width > 0 && b.height > 0;
          };
          return [...document.querySelectorAll('main button, header button, main [role="tab"]')]
            .filter(vis)
            .filter((b) => !b.disabled && !b.closest('form') && !rx.test(`${b.innerText} ${b.getAttribute('aria-label') ?? ''}`) && b.type !== 'submit')
            .map((b, i) => {
              b.dataset.s2 = String(i);
              return { i, name: (b.getAttribute('aria-label') || b.innerText).trim().slice(0, 30) };
            });
        }, DESTRUCTIVE.source);
        const bad = [];
        for (const t of targets.slice(0, 25)) {
          const pe = p.qa.errors.length;
          const before = await p.evaluate(() => location.pathname);
          const el = await p.$(`[data-s2="${t.i}"]`);
          if (!el) continue;
          await el.click().catch(() => {});
          clicked += 1;
          await wait(350);
          if (p.qa.errors.length > pe) bad.push(`"${t.name}": ${p.qa.errors.slice(pe).join(' | ').slice(0, 100)}`);
          const blank = await p.evaluate(() => (document.querySelector('main') ?? document.body).innerText.trim().length < 10);
          if (blank) bad.push(`"${t.name}": page went blank`);
          await p.keyboard.press('Escape');
          await wait(150);
          if ((await p.evaluate(() => location.pathname)) !== before) await go(p, route, 300);
        }
        return bad.length === 0 || bad.join('; ');
      });
    }
    console.log(`E: clicked ${clicked} controls; ${blockedWrites} write requests blocked`);
  }

  timings.sort((x, y) => y.ms - x.ms);
  const summary = saveResults({ timings, ...extra, links: [...allLinks.values()] }, process.env.STAGE2_OUT ?? 'stage2-results.json');
  console.log('\nSlowest at 390 px:', timings.slice(0, 6).map((x) => `${x.route} ${x.ms} ms`).join(', '));
  console.log('Warnings:', extra.warnings.length, extra.warnings.slice(0, 15).join(' | '));
  console.log('SUMMARY', JSON.stringify(summary));
} finally {
  await browser.close();
}
