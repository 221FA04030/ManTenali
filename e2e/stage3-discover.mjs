/*
 * Stage 3, step 1: form discovery. Opens every form screen as the role that uses it and records
 * its real fields (label, type, required, limits) and submit buttons, so the inventory comes from
 * the running app. Read-only: it opens screens and never submits.
 * Output: e2e/results/s3-forms.json
 */
import { writeFileSync } from 'node:fs';
import { api, go, launch, session, wait, OUT } from './lib.mjs';

const ACC = {
  user: ['user@demo.example', 'DemoUser#2026'],
  owner: ['owner@demo.example', 'DemoOwner#2026'],
  admin: ['admin@demo.example', 'DemoAdmin#2026'],
};

const fieldsOf = (page) =>
  page.evaluate(() => {
    const vis = (e) => e.offsetParent !== null || e.getClientRects().length > 0;
    const nameOf = (e) => {
      const l = e.labels?.[0]?.innerText || e.closest('label')?.innerText || e.getAttribute('aria-label') || '';
      const by = e.getAttribute('aria-labelledby');
      const lb = by ? by.split(' ').map((id) => document.getElementById(id)?.innerText ?? '').join(' ') : '';
      return (l || lb || e.placeholder || e.name || '').replace(/\s+/g, ' ').trim().slice(0, 70);
    };
    const fields = [...document.querySelectorAll('main input, main textarea, main select, [role=dialog] input, [role=dialog] textarea, [role=dialog] select')]
      .filter((e) => e.type !== 'hidden' && (vis(e) || e.type === 'file' || e.type === 'radio' || e.type === 'checkbox'))
      .map((e) => ({
        label: nameOf(e),
        tag: e.tagName.toLowerCase(),
        type: e.type,
        required: e.required || e.getAttribute('aria-required') === 'true',
        maxLength: e.maxLength > 0 ? e.maxLength : undefined,
        min: e.min || undefined,
        max: e.max || undefined,
        options: e.tagName === 'SELECT' ? [...e.options].map((o) => o.text).slice(0, 12) : undefined,
      }));
    const submits = [...document.querySelectorAll('main button[type=submit], [role=dialog] button[type=submit]')].filter(vis).map((b) => b.innerText.trim());
    const forms = document.querySelectorAll('main form, [role=dialog] form').length;
    return { forms, fields, submits, heading: document.querySelector('main h1, main h2')?.innerText?.trim() };
  });

const out = [];
async function visit(page, id, name, path, before) {
  try {
    await go(page, path, 1200);
    if (before) await before(page);
    await wait(500);
    const f = await fieldsOf(page);
    out.push({ id, name, path, ...f });
    console.log(`${id} ${name} ${path}: ${f.fields.length} fields, ${f.forms} form(s), submit: ${f.submits.join(' | ')}`);
  } catch (e) {
    out.push({ id, name, path, error: e.message });
    console.log(`${id} ${name} ${path}: ERROR ${e.message}`);
  }
}
const click = (re) => async (page) => {
  const ok = await page.evaluate((src) => {
    const rx = new RegExp(src, 'i');
    const b = [...document.querySelectorAll('button, a')].find((x) => rx.test(x.innerText.trim() || x.getAttribute('aria-label') || '') && x.offsetParent !== null);
    if (b) b.click();
    return Boolean(b);
  }, re.source);
  if (!ok) throw new Error(`no button ${re}`);
  await wait(700);
};

const browser = await launch();
try {
  // Signed out
  let p = await session(browser);
  await visit(p, 'F01', 'Sign in', '/login');
  await visit(p, 'F02', 'Create account', '/login', click(/^(create (an )?account|sign up|register)/));
  await visit(p, 'F03', 'Header search', '/', click(/^search$/));
  await p.ctx.close();

  // User
  p = await session(browser, { email: ACC.user[0], password: ACC.user[1] });
  const biz = (await api(p, 'GET', '/businesses?limit=50')).body.data;
  const reviewable = biz.find((b) => b.slug) ?? biz[0];
  const posts = (await api(p, 'GET', '/posts?limit=20')).body?.data ?? [];
  const myListings = (await api(p, 'GET', '/marketplace/mine')).body?.data ?? [];
  const mySubs = (await api(p, 'GET', '/events/submissions/mine')).body?.data ?? [];
  console.log(`ids: business ${reviewable?.slug}, posts ${posts.length}, my ads ${myListings.length}, my event submissions ${mySubs.length}`);
  await visit(p, 'F04', 'Search page', '/search');
  await visit(p, 'F05', 'Marketplace search', '/marketplace');
  await visit(p, 'F06', 'Food search', '/food');
  await visit(p, 'F07', 'Profile (edit details)', '/profile', click(/^edit/));
  await visit(p, 'F09', 'Suggest a place / report a problem', '/suggest');
  await visit(p, 'F10', 'Report dialog (business)', `/businesses/${reviewable.slug}`, click(/^report/));
  await visit(p, 'F11', 'Write a review', `/businesses/${reviewable.slug}`, click(/write a review|add a review|^review/));
  await visit(p, 'F12', 'New community post', '/community/new');
  const mine = posts.find((x) => x.canEdit || x.isMine) ?? null;
  if (mine) await visit(p, 'F13', 'Edit community post', `/community/${mine.id}/edit`);
  if (posts[0]) await visit(p, 'F14', 'Comment on a post', `/community/${posts[0].id}`);
  await visit(p, 'F15', 'Post an ad (Marketplace)', '/marketplace/create');
  if (myListings[0]) await visit(p, 'F16', 'Edit my ad', `/marketplace/listing/${myListings[0].id}/edit`);
  await visit(p, 'F18', 'Submit an event', '/events/submit');
  if (mySubs[0]) await visit(p, 'F19', 'My event submission', `/events/submissions/${mySubs[0].id}`);
  await visit(p, 'F20', 'Add a business (user)', '/manage/new');
  await visit(p, 'F24', 'Events filters', '/events');
  await visit(p, 'F25', 'Offers filters', '/offers');
  await p.ctx.close();

  // Owner
  p = await session(browser, { email: ACC.owner[0], password: ACC.owner[1] });
  const ownBiz = (await api(p, 'GET', '/businesses/mine')).body?.data ?? [];
  const live = ownBiz.find((b) => b.status === 'published') ?? ownBiz[0];
  console.log(`owner businesses: ${ownBiz.map((b) => `${b.status}`).join(',')}`);
  if (live) {
    await visit(p, 'F21', 'Edit my business', `/manage/businesses/${live.id}`);
    await visit(p, 'F22', 'New offer', `/manage/businesses/${live.id}/offers/new`);
    const offers = (await api(p, 'GET', '/offers/mine')).body?.data ?? [];
    if (offers[0]) await visit(p, 'F23', 'Edit offer', `/manage/offers/${offers[0].id}/edit`);
  }
  await p.ctx.close();

  // Admin
  p = await session(browser, { email: ACC.admin[0], password: ACC.admin[1] });
  const users = (await api(p, 'GET', '/admin/users?limit=5')).body?.data ?? [];
  const subs = (await api(p, 'GET', '/admin/submissions?limit=5')).body?.data ?? [];
  const evq = (await api(p, 'GET', '/admin/event-submissions?limit=5')).body?.data ?? [];
  const aevents = (await api(p, 'GET', '/admin/events?limit=5')).body?.data ?? [];
  console.log(`admin ids: users ${users.length}, submissions ${subs.length}, event queue ${evq.length}, events ${aevents.length}`);
  await visit(p, 'A01', 'Users search', '/admin/users');
  if (users[0]) await visit(p, 'A02', 'User detail (role / status / remove)', `/admin/users/${users[0].id}`);
  await visit(p, 'A03', 'Roles (create role)', '/admin/roles', click(/new role|create role|add role/));
  await visit(p, 'A04', 'Admin: new business', '/admin/businesses/new');
  await visit(p, 'A05', 'Admin: edit business', `/admin/businesses/${biz[0].slug}/edit`);
  if (subs[0]) await visit(p, 'A06', 'Business submission review', `/admin/submissions/${subs[0].id}`);
  await visit(p, 'A07', 'Categories', '/admin/categories');
  if (evq[0]) await visit(p, 'A08', 'Event submission review', `/admin/event-submissions/${evq[0].id}`);
  await visit(p, 'A09', 'Admin: new event', '/admin/events/new');
  if (aevents[0]) await visit(p, 'A10', 'Admin: edit event', `/admin/events/${aevents[0].id}/edit`);
  await visit(p, 'A11', 'Reports', '/admin/reports');
  await visit(p, 'A12', 'Moderation', '/admin/moderation');
  await visit(p, 'A13', 'Marketplace review', '/admin/marketplace');
  await visit(p, 'A14', 'Activity log filters', '/admin/audit');
  await p.ctx.close();
} finally {
  writeFileSync(new URL('s3-forms.json', OUT), JSON.stringify(out, null, 1));
  await browser.close();
}
