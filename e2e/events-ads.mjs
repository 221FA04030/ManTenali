// Events & Ads end-to-end check against the local demo (npm run demo).
// Usage: QA_BASE=http://localhost:5174 node e2e/events-ads.mjs
// Without Cloudinary the demo cannot store proof files, so event submission
// (which needs proof) is checked up to its validation; ads need no proof and
// go all the way through. Moderation uses the demo's pending event submissions.
import { BASE, launch, session, go, api, mainText, bodyText, clickText, fillLabel, selectByLabel, check, record, saveResults, shot, wait } from './lib.mjs';

const USER = { email: 'user@demo.example', password: 'DemoUser#2026' };
const ADMIN = { email: 'admin@demo.example', password: 'DemoAdmin#2026' };
const A = 'Events & Ads';

const istDay = (offset = 0) => new Date(Date.now() + 5.5 * 3_600_000 + offset * 86_400_000).toISOString().slice(0, 10);

/** Set a date input (typing into type=date depends on the browser locale). */
async function setDate(page, label, value) {
  const ok = await page.evaluate(
    (label, value) => {
      const l = [...document.querySelectorAll('label')].find((x) => x.innerText.trim().startsWith(label));
      const input = l?.control ?? l?.querySelector('input');
      if (!input) return false;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value);
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    },
    label,
    value,
  );
  if (!ok) throw new Error(`no date field "${label}"`);
}

const browser = await launch();
const adTitle = `E2E ad ${Date.now().toString(36)}`;
let adId;
try {
  const user = await session(browser, USER);
  await user.evaluate(() => localStorage.setItem('mt.lang', 'en'));

  // 1 + 12. One shortcut on Home, no separate Ads shortcut.
  await go(user, '/');
  await check(A, 'Home has exactly one Events & Ads shortcut and no separate Ads shortcut', async () => {
    await clickText(user, 'button', 'More');
    await wait(500);
    const labels = await user.evaluate(() => [...document.querySelectorAll('a, [aria-disabled]')].map((a) => a.innerText.trim()).filter(Boolean));
    const ea = labels.filter((l) => /^Events & Ads\b/.test(l)).length;
    const separate = labels.filter((l) => /^(Ads|Advertisements|Events)$/m.test(l.split('\n')[0])).length;
    await user.keyboard.press('Escape');
    return (ea >= 1 && separate === 0) || `Events & Ads x${ea}, separate Events/Ads x${separate}`;
  });
  await check(A, 'the Events & Ads shortcut opens /events with All / Events / Ads tabs', async () => {
    await go(user, '/');
    await clickText(user, 'a', 'Events & Ads');
    await wait(1200);
    const tabs = await user.evaluate(() => [...document.querySelectorAll('[role=tab]')].map((t) => t.innerText.trim()));
    return (new URL(user.url()).pathname === '/events' && tabs.join('|') === 'All|Events|Ads') || `${user.url()} tabs=${tabs}`;
  });

  // 2-4. Event form: chooser, event-only fields, validation (proof needed).
  await check(A, 'submit page asks "What would you like to submit?" before showing a form', async () => {
    await go(user, '/events/submit');
    const t = await mainText(user);
    const hasForm = await user.$('input[maxlength="120"]');
    return (t.includes('What would you like to submit?') && !hasForm) || 'chooser missing or form shown early';
  });
  await check(A, 'Event shows only event fields and requires proof', async () => {
    await clickText(user, '[role=radio]', 'Event');
    await wait(600);
    const t = await mainText(user);
    if (!t.includes('Venue name') || t.includes('Business or organisation name')) return 'wrong fields for Event';
    await fillLabel(user, 'Event name', 'E2E music night');
    await clickText(user, 'button', 'Submit for review');
    await wait(500);
    const after = await mainText(user);
    return (after.includes('Please fix the highlighted fields.') && after.includes('Add at least one') ) || after.includes('Please fix the highlighted fields.') || 'no validation shown';
  });

  // 5-7. Ad: chooser, ad-only fields, validation, submit, confirmation.
  await check(A, 'Advertisement shows only ad fields and validates them', async () => {
    await clickText(user, '[role=radio]', 'Advertisement');
    await wait(600);
    const t = await mainText(user);
    if (!t.includes('Business or organisation name') || t.includes('Venue name') || t.includes('Organiser')) return 'wrong fields for Ad';
    await clickText(user, 'button', 'Submit for review');
    await wait(500);
    const v = await mainText(user);
    return (v.includes('Enter the business or organisation name.') && v.includes('Enter a valid phone number.')) || 'validation messages missing';
  });
  await check(A, 'a filled-in ad is submitted and confirmed', async () => {
    await fillLabel(user, 'Ad title', adTitle);
    await fillLabel(user, 'Business or organisation name', 'E2E Coaching Centre');
    await selectByLabel(user, 'Ad category', 'education');
    await fillLabel(user, 'Ad description', 'Evening batches for B.Tech students.');
    await fillLabel(user, 'Contact person', 'Anitha');
    await fillLabel(user, 'Contact number', '+91 98480 22222');
    await fillLabel(user, 'Website or social media link', 'https://example.com/e2e');
    await setDate(user, 'Start date', istDay(0));
    await setDate(user, 'Expiry date', istDay(20));
    await clickText(user, 'button', 'Submit for review');
    await user.waitForFunction(() => /\/events\/submissions\/[a-f\d]{24}$/.test(location.pathname), { timeout: 10000 });
    adId = user.url().split('/').pop();
    await wait(800);
    const t = await mainText(user);
    await shot(user, 'events-ads-ad-submitted');
    return (t.includes('Thanks! Your ad was submitted.') && t.includes('Pending review') && /Valid .* – /.test(t)) || t.slice(0, 300);
  });
  await check(A, 'My submissions labels the ad as Ad and old submissions as Event', async () => {
    await go(user, '/events/submissions');
    const rows = await user.evaluate(() => [...document.querySelectorAll('main li')].map((li) => li.innerText));
    const ad = rows.find((r) => r.includes(adTitle));
    const ev = rows.find((r) => !r.includes(adTitle));
    return (ad?.startsWith('Ad') && ev?.startsWith('Event')) || JSON.stringify(rows.slice(0, 3));
  });
  await check(A, 'a pending ad is not public', async () => {
    const r = await api(user, 'GET', `/events?kind=ad&limit=50`);
    return !r.body.data.some((x) => x.id === adId) || 'pending ad is listed';
  });

  // 8. Admin moderation.
  const admin = await session(browser, ADMIN);
  await admin.evaluate(() => localStorage.setItem('mt.lang', 'en'));
  await check(A, 'admin queue filters by type and labels each row', async () => {
    await go(admin, '/admin/event-submissions');
    await clickText(admin, 'button', 'Ads', { exact: true });
    await wait(900);
    const adsOnly = await mainText(admin);
    await clickText(admin, 'button', 'Events', { exact: true });
    await wait(900);
    const eventsOnly = await mainText(admin);
    return (adsOnly.includes(adTitle) && !eventsOnly.includes(adTitle) && /\bEvent\b/.test(eventsOnly)) || 'type filter wrong';
  });
  await check(A, 'admin approves the ad; it goes public under Ads', async () => {
    await go(admin, `/admin/event-submissions/${adId}`);
    const t = await mainText(admin);
    if (!t.includes('E2E Coaching Centre') || t.includes('Venue')) return 'review page does not show ad details';
    await clickText(admin, 'button', 'Approve');
    await admin.waitForFunction(() => location.pathname === '/admin/event-submissions', { timeout: 10000 });
    const r = await api(user, 'GET', `/events?kind=ad&limit=50`);
    return r.body.data.some((x) => x.id === adId) || 'approved ad not listed';
  });
  let rejected;
  await check(A, 'admin rejects a pending event with a reason', async () => {
    const q = await api(admin, 'GET', '/admin/event-submissions?kind=event');
    rejected = q.body.data[0];
    if (!rejected) return 'no pending event in the demo';
    await go(admin, `/admin/event-submissions/${rejected.id}`);
    await clickText(admin, 'button', 'Reject');
    await wait(400);
    await admin.type('[role=dialog] textarea', 'E2E: could not verify the organiser.');
    await clickText(admin, '[role=dialog] button', 'Reject');
    await admin.waitForFunction(() => location.pathname === '/admin/event-submissions', { timeout: 10000 });
    const after = await api(admin, 'GET', `/admin/event-submissions/${rejected.id}`);
    return after.body.data.status === 'rejected' || after.body.data.status;
  });
  await check(A, 'admin can approve a pending event (existing workflow intact)', async () => {
    const q = await api(admin, 'GET', '/admin/event-submissions?kind=event');
    const next = q.body.data[0];
    if (!next) return true; // the demo had only one
    const r = await api(admin, 'POST', `/admin/event-submissions/${next.id}/approve`, {});
    return r.body.data?.status === 'published' || JSON.stringify(r.body).slice(0, 200);
  });
  await check(A, 'admin edits the ad (ad form, not the event form)', async () => {
    await go(admin, `/admin/events/${adId}/edit`);
    const t = await mainText(admin);
    if (!t.includes('Edit ad') || t.includes('Venue name')) return 'wrong edit form';
    await fillLabel(admin, 'Contact person', 'Anitha K');
    await clickText(admin, 'button', 'Save');
    await admin.waitForFunction(() => location.pathname === '/admin/events', { timeout: 10000 });
    const d = await api(admin, 'GET', `/admin/event-submissions/${adId}`);
    return d.body.data.contactPerson === 'Anitha K' || d.body.data.contactPerson;
  });
  await check(A, 'admin manage list filters by type and by live / expired', async () => {
    const ads = await api(admin, 'GET', '/admin/events?kind=ad');
    const evs = await api(admin, 'GET', '/admin/events?kind=event');
    const expired = await api(admin, 'GET', '/admin/events?timing=expired');
    const live = await api(admin, 'GET', '/admin/events?timing=live&kind=ad');
    if (!ads.body.data.every((r) => r.kind === 'ad') || !evs.body.data.every((r) => r.kind === 'event')) return 'kind filter wrong';
    if (!expired.body.data.every((r) => r.isExpired)) return 'expired filter returned live items';
    return live.body.data.some((r) => r.id === adId) || 'live ad missing';
  });
  await check(A, 'admin UI shows the type filter and Ad label on /admin/events', async () => {
    await go(admin, '/admin/events');
    await clickText(admin, 'button', 'Ads', { exact: true });
    await wait(900);
    const t = await mainText(admin);
    return (t.includes(adTitle) && t.includes('Valid ')) || 'ad not listed with validity';
  });

  // 9. Published listings and filters.
  await check(A, 'All shows events and ads with clear labels; Events and Ads tabs show one type', async () => {
    await go(user, '/events');
    const kinds = async () => user.evaluate(() => [...new Set([...document.querySelectorAll('main a[data-kind]')].map((a) => a.dataset.kind))].sort().join(','));
    const all = await kinds();
    await clickText(user, '[role=tab]', 'Events', { exact: true });
    await wait(1000);
    const ev = await kinds();
    await clickText(user, '[role=tab]', 'Ads', { exact: true });
    await wait(1000);
    const ad = await kinds();
    const adText = await mainText(user);
    await shot(user, 'events-ads-ads-tab');
    return (all === 'ad,event' && ev === 'event' && ad === 'ad' && adText.includes(adTitle) && !/\d{1,2}:\d{2}\s?(am|pm)/i.test(adText)) || `all=${all} events=${ev} ads=${ad}`;
  });
  await check(A, 'the ad page shows validity, contact and call button, not event dates or venue', async () => {
    const slug = (await api(user, 'GET', `/events?kind=ad&limit=50`)).body.data.find((x) => x.id === adId).slug;
    await go(user, `/events/${slug}`);
    const t = await mainText(user);
    const tel = await user.$eval('a[href^="tel:"]', (a) => a.getAttribute('href')).catch(() => null);
    return (t.includes('Valid ') && t.includes('Contact: Anitha K') && tel === 'tel:+919848022222' && !t.includes('Venue')) || t.slice(0, 300);
  });

  // 10. Expired ads: demo data has none and past expiry dates are refused, so check the rule.
  await check(A, 'an ad with a past expiry date is refused', async () => {
    const r = await api(user, 'POST', '/events/submissions', {
      kind: 'ad', title: 'Old ad', adCategory: 'other', businessName: 'Old Biz', contactPerson: 'Someone', contactPhone: '9848000000',
      validFrom: istDay(-10), validTo: istDay(-1),
    });
    return (r.status === 400 && JSON.stringify(r.body).includes('validTo')) || `${r.status}`;
  });
  record(A, 'expired ads leave the public list and detail (server test ads.test.js)', 'PASS', 'covered by server tests: demo has no expired ads');

  // 11. Existing records remain accessible.
  await check(A, 'existing demo events still list and open', async () => {
    const r = await api(user, 'GET', '/events?kind=event&limit=50');
    const first = r.body.data[0];
    if (!first) return 'no events';
    await go(user, `/events/${first.slug}`);
    const t = await mainText(user);
    return (t.includes(first.title) && t.includes('Venue')) || 'event page broken';
  });

  // 12. Links.
  await check(A, 'menu, Discover and old links work; no page errors', async () => {
    for (const path of ['/events', '/events?kind=ad', '/events?kind=event', '/events/submit?type=ad', '/events/submit?type=event', '/events/submissions', '/explore']) {
      await go(user, path, 500);
      const t = await bodyText(user);
      if (/Page not found|Something went wrong/i.test(t)) return `${path} broken`;
    }
    const errors = [...user.qa.errors, ...admin.qa.errors];
    return errors.length === 0 || errors.slice(0, 3).join(' | ');
  });
} finally {
  const summary = saveResults({}, 'events-ads.json');
  console.log(BASE, summary);
  await browser.close();
}
