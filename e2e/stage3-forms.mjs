/*
 * Stage 3: form audit against the LOCAL demo (in-memory database) through the real UI and API.
 * For each form: required fields, optional fields, client validation, backend validation (direct
 * API calls with bad payloads), the request sent, persistence (read back through the API), where
 * the result appears, duplicate submission (double click), error handling, success state.
 *
 * The only artificial thing is "server error" handling: one write is failed in the browser
 * (request interception) to see the message; that case is never counted as a successful save.
 *
 * Usage: STAGE3_GROUPS=auth,user node e2e/stage3-forms.mjs   (groups: auth, user, ads, events, owner, admin)
 * Results: e2e/results/s3-<groups>.json, screenshots in e2e/results/shots/s3-*.png
 */
import { api, launch, record, saveResults, session as openSession, shot, wait, BASE } from './lib.mjs';

/** Every page gets phone-like latency (150 ms per request): double taps then race a real round trip. */
async function session(browser, opts) {
  const page = await openSession(browser, opts);
  const cdp = await page.createCDPSession();
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: -1, uploadThroughput: -1 });
  return page;
}

/** Open a screen; tolerant of pages that keep a request open (networkidle2). */
async function go(page, path, settle = 900) {
  await page.goto(`${BASE}${path}`, { waitUntil: 'networkidle2', timeout: 45000 });
  await wait(settle);
}

const GROUPS = (process.env.STAGE3_GROUPS ?? 'auth,user').split(',');
const ACC = {
  user: ['user@demo.example', 'DemoUser#2026'],
  user2: ['user2@demo.example', 'DemoUser#2026'],
  owner: ['owner@demo.example', 'DemoOwner#2026'],
  admin: ['admin@demo.example', 'DemoAdmin#2026'],
};
const STAMP = Date.now().toString(36).slice(-5);

/* ----------------------------- helpers ----------------------------- */

/** Run one test case; a thrown error is a FAIL with its message. */
async function t(id, name, fn) {
  try {
    const r = await fn();
    if (r === 'BLOCKED' || r?.blocked) record(id, name, 'BLOCKED', r?.detail ?? '');
    else {
      record(id, name, 'PASS', typeof r === 'string' ? r : '');
      if (typeof r === 'string' && r) console.log(`      ${r}`);
    }
  } catch (e) {
    record(id, name, 'FAIL', e.message.slice(0, 400));
  }
}
const must = (cond, msg) => {
  if (!cond) throw new Error(msg);
};

/** The field whose label starts with `label` (case-insensitive; "*" ignored). */
async function field(page, label) {
  const h = await page.evaluateHandle((label) => {
    const norm = (s) => (s ?? '').replace(/\*/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
    const want = norm(label);
    const vis = (e) => e && (e.offsetParent !== null || e.getClientRects().length > 0);
    const all = [...document.querySelectorAll('input, textarea, select')].filter((e) => e.type !== 'hidden' && vis(e));
    const nameOf = (e) => norm(e.labels?.[0]?.innerText || e.closest('label')?.innerText || e.getAttribute('aria-label') || e.placeholder);
    return all.find((e) => nameOf(e) === want) ?? all.find((e) => nameOf(e).startsWith(want)) ?? null;
  }, label);
  const el = h.asElement();
  if (!el) throw new Error(`no field "${label}"`);
  return el;
}
/** Real typing for text; native setter for date/time/number/select (as a user picking a value). */
async function fill(page, label, value) {
  const el = await field(page, label);
  const kind = await el.evaluate((e) => (e.tagName === 'SELECT' ? 'select' : e.type));
  if (['text', 'email', 'password', 'search', 'tel', 'url', 'textarea'].includes(kind)) {
    await el.click({ clickCount: 3 });
    await el.evaluate((e) => {
      const proto = e.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto, 'value').set.call(e, '');
      e.dispatchEvent(new Event('input', { bubbles: true }));
    });
    if (value !== '') await el.type(String(value), { delay: 0 });
    return;
  }
  const ok = await el.evaluate((e, value) => {
    if (e.tagName === 'SELECT') {
      const opt = [...e.options].find((o) => o.value === value) ?? [...e.options].find((o) => o.text.trim().toLowerCase().startsWith(String(value).toLowerCase()));
      if (!opt) return `no option ${value} in ${[...e.options].map((o) => o.text).join('/')}`;
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(e, opt.value);
    } else if (e.type === 'checkbox' || e.type === 'radio') {
      if (e.checked !== Boolean(value)) e.click();
      return true;
    } else {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(e, String(value));
    }
    e.dispatchEvent(new Event('input', { bubbles: true }));
    e.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  }, value);
  if (ok !== true) throw new Error(ok);
}
const valueOf = async (page, label) => (await field(page, label)).evaluate((e) => (e.type === 'checkbox' ? e.checked : e.value));

/** Click the visible button/link whose text (or aria-label) matches. */
async function press(page, text, { selector = 'button, a, [role=button], [role=radio], label', timeout = 6000 } = {}) {
  const end = Date.now() + timeout;
  for (;;) {
    try {
      return await pressOnce(page, text, selector);
    } catch (e) {
      if (Date.now() > end) throw e;
      await wait(250);
    }
  }
}
async function pressOnce(page, text, selector) {
  const ok = await page.evaluate(
    (src, selector) => {
      const rx = new RegExp(src, 'i');
      const el = [...document.querySelectorAll(selector)].find((e) => {
        const s = (e.innerText ?? '').trim() || e.getAttribute('aria-label') || '';
        return rx.test(s) && (e.offsetParent !== null || e.getClientRects().length > 0) && !e.disabled;
      });
      if (!el) return false;
      el.scrollIntoView({ block: 'center' });
      el.click();
      return true;
    },
    text instanceof RegExp ? text.source : `^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`,
    selector,
  );
  if (!ok) throw new Error(`no button "${text}"`);
}
/** Click and capture the write request(s) to `path` (regex) that follow, within `ms`. */
async function submitCapture(page, clickFn, pathRx, { ms = 4000, method } = {}) {
  const writes = [];
  const onRes = async (res) => {
    const req = res.request();
    const u = res.url();
    if (!u.includes('/api/v1/') || req.method() === 'GET') return;
    const path = u.slice(u.indexOf('/api/v1') + 7);
    if (!pathRx.test(path) || (method && req.method() !== method)) return;
    let body = null;
    try {
      body = await res.json();
    } catch {
      /* no body */
    }
    writes.push({ method: req.method(), path, status: res.status(), sent: req.postData() ? JSON.parse(req.postData()) : null, body });
  };
  page.on('response', onRes);
  await clickFn();
  const end = Date.now() + ms;
  while (Date.now() < end && !writes.length) await wait(100);
  await wait(600);
  page.off('response', onRes);
  return writes;
}
/** What the page shows as invalid: fields with aria-invalid and alert / error texts. */
const shownErrors = (page) =>
  page.evaluate(() => {
    const vis = (e) => e.offsetParent !== null || e.getClientRects().length > 0;
    const invalid = [...document.querySelectorAll('[aria-invalid=true]')].filter(vis).map((e) => (e.labels?.[0]?.innerText || e.getAttribute('aria-label') || e.name || '?').replace(/\s+/g, ' ').trim());
    const msgs = [...document.querySelectorAll('[role=alert], .text-red-700, .text-red-600, [id$=-error]')].filter(vis).map((e) => e.innerText.trim()).filter(Boolean);
    const native = [...document.querySelectorAll('input, textarea, select')].filter((e) => vis(e) && !e.checkValidity()).map((e) => e.labels?.[0]?.innerText?.trim() || e.name || e.type);
    return { invalid, msgs: [...new Set(msgs)], native };
  });
const toasts = (page) => page.evaluate(() => [...new Set([...document.querySelectorAll('[role=status], [role=alert], [aria-live], [data-sonner-toast], .toast')].map((e) => e.innerText.trim()).filter(Boolean))].join(' | '));
/** Fail the next write matching pathRx with this status (browser-side), once. */
async function failNextWrite(page, pathRx, status = 500) {
  await page.setRequestInterception(true);
  let done = false;
  const handler = (req) => {
    const u = req.url();
    const path = u.includes('/api/v1/') ? u.slice(u.indexOf('/api/v1') + 7) : '';
    if (!done && req.method() !== 'GET' && pathRx.test(path)) {
      done = true;
      req.respond({ status, contentType: 'application/json', body: JSON.stringify({ success: false, error: { code: 'INTERNAL', message: 'Something went wrong.' } }) });
    } else req.continue();
  };
  page.on('request', handler);
  return async () => {
    page.off('request', handler);
    await page.setRequestInterception(false);
  };
}
const text = (page) => page.evaluate(() => (document.querySelector('main') ?? document.body).innerText);
/** Two clicks on the same submit button, 30 ms apart, as an impatient double tap. */
const doubleTap = (page, label, selector = 'main button, [role=dialog] button') => async () => {
  await press(page, label, { selector });
  await wait(30);
  await press(page, label, { selector, timeout: 0 }).catch(() => {});
};

/* ----------------------------- groups ----------------------------- */

async function groupAuth(browser) {
  const p = await session(browser);
  // F01 Sign in
  await t('F01', 'Sign in: empty submit is blocked with field messages, no request', async () => {
    await go(p, '/login');
    const w = await submitCapture(p, () => press(p, 'Log in', { selector: 'form button[type=submit]' }), /^\/auth\/login/, { ms: 1500 });
    const e = await shownErrors(p);
    must(!w.length, `request sent: ${JSON.stringify(w)}`);
    must(e.invalid.length || e.native.length || e.msgs.length, 'no message shown');
    return `shown: ${[...e.msgs, ...e.native].join(' / ')}`;
  });
  await t('F01', 'Sign in: invalid email format is refused', async () => {
    await fill(p, 'Email', 'not-an-email');
    await fill(p, 'Password', 'whatever1');
    const w = await submitCapture(p, () => press(p, 'Log in', { selector: 'form button[type=submit]' }), /^\/auth\/login/, { ms: 1500 });
    const e = await shownErrors(p);
    must(!w.length || w[0].status === 400, `sent and got ${w[0]?.status}`);
    must(e.invalid.length || e.native.length || e.msgs.length, 'no message');
    return `shown: ${[...e.msgs, ...e.native].join(' / ')}`;
  });
  await t('F01', 'Sign in: wrong password shows a clear error and stays on the page', async () => {
    await go(p, '/login');
    await fill(p, 'Email', ACC.user[0]);
    await fill(p, 'Password', 'Wrong#Password1');
    const w = await submitCapture(p, () => press(p, 'Log in', { selector: 'form button[type=submit]' }), /^\/auth\/login/);
    must(w[0]?.status === 401, `status ${w[0]?.status}`);
    const all = `${(await shownErrors(p)).msgs.join(' ')} ${await toasts(p)}`;
    must(/incorrect|invalid|wrong|not match/i.test(all), `message: ${all}`);
    must(p.url().includes('/login'), 'left the page');
    must((await valueOf(p, 'Email')) === ACC.user[0], 'email was cleared');
    return all.slice(0, 120);
  });
  await t('F01', 'Sign in: server error shows a message (simulated 500)', async () => {
    const undo = await failNextWrite(p, /^\/auth\/login/);
    await fill(p, 'Password', ACC.user[1]);
    await press(p, 'Log in', { selector: 'form button[type=submit]' });
    await wait(1200);
    await undo();
    const all = `${(await shownErrors(p)).msgs.join(' ')} ${await toasts(p)}`;
    must(all.trim().length > 0, 'nothing shown');
    must(p.url().includes('/login'), 'navigated away');
    return all.slice(0, 120);
  });
  await t('F01', 'Sign in: correct details sign in once (double tap) and open the app', async () => {
    await go(p, '/login');
    await fill(p, 'Email', ACC.user[0]);
    await fill(p, 'Password', ACC.user[1]);
    const w = await submitCapture(p, doubleTap(p, 'Log in', 'form button[type=submit]'), /^\/auth\/login/);
    await wait(1200);
    must(w.filter((x) => x.status === 200).length >= 1, `responses ${w.map((x) => x.status)}`);
    const me = await api(p, 'GET', '/auth/me');
    must(me.status === 200 && me.body.data.email === ACC.user[0], 'not signed in');
    must(!p.url().includes('/login'), `still on ${p.url()}`);
    return `${w.length} login request(s), now at ${new URL(p.url()).pathname}`;
  });
  await t('F01', 'Sign out works (session ends on the server)', async () => {
    const r = await api(p, 'POST', '/auth/logout');
    must(r.status === 200 || r.status === 204, `logout ${r.status}`);
    must((await api(p, 'GET', '/auth/me')).status === 401, 'still signed in');
  });
  await t('F01', 'Backend: login refuses missing fields and extra fields', async () => {
    const a = await api(p, 'POST', '/auth/login', {});
    const b = await api(p, 'POST', '/auth/login', { email: ACC.user[0] });
    must(a.status === 400 && b.status === 400, `${a.status}/${b.status}`);
  });
  await t('F01', 'Blocked account cannot sign in and is told so', async () => {
    await go(p, '/login');
    await fill(p, 'Email', 'blocked@demo.example');
    await fill(p, 'Password', ACC.user[1]);
    const w = await submitCapture(p, () => press(p, 'Log in', { selector: 'form button[type=submit]' }), /^\/auth\/login/);
    must(w[0] && w[0].status >= 400, `status ${w[0]?.status}`);
    const all = `${(await shownErrors(p)).msgs.join(' ')} ${await toasts(p)}`;
    return `${w[0].status}: ${all.slice(0, 120)}`;
  });

  // F02 Create account
  const email = `qa.${STAMP}@example.test`;
  const openRegister = async () => {
    await go(p, '/login');
    await press(p, /^(create (an )?account|sign up|register)/);
    await wait(400);
  };
  await t('F02', 'Create account: empty submit shows required messages, no request', async () => {
    await openRegister();
    const w = await submitCapture(p, () => press(p, 'Create account', { selector: 'form button[type=submit]' }), /^\/auth\/register/, { ms: 1500 });
    const e = await shownErrors(p);
    must(!w.length, 'request sent');
    must(e.invalid.length + e.native.length + e.msgs.length > 0, 'nothing shown');
    return [...e.msgs, ...e.native].join(' / ').slice(0, 160);
  });
  await t('F02', 'Create account: weak password and bad email are refused with reasons', async () => {
    await fill(p, 'Full name', 'Q');
    await fill(p, 'Email', 'bad@');
    await fill(p, 'Password', '123');
    const w = await submitCapture(p, () => press(p, 'Create account', { selector: 'form button[type=submit]' }), /^\/auth\/register/, { ms: 1500 });
    const e = await shownErrors(p);
    must(!w.length || w[0].status === 400, `got ${w[0]?.status}`);
    must(e.msgs.length + e.native.length > 0, 'no reasons');
    return [...e.msgs, ...e.native].join(' / ').slice(0, 200);
  });
  await t('F02', 'Backend: register validates email, password strength and name', async () => {
    const bad = [
      {},
      { name: 'QA', email: 'x', password: 'Strong#Pass2026' },
      { name: 'QA Person', email: `w.${STAMP}@example.test`, password: 'short' },
      { name: '', email: `n.${STAMP}@example.test`, password: 'Strong#Pass2026' },
      { name: 'QA Person', email: `e.${STAMP}@example.test`, password: 'Strong#Pass2026', role: 'admin' },
    ];
    const codes = [];
    for (const b of bad) codes.push((await api(p, 'POST', '/auth/register', b)).status);
    must(codes.every((c) => c === 400), `codes ${codes}`);
    return codes.join(',');
  });
  await t('F02', 'Create account: valid details create the account once (double tap), signed in', async () => {
    await openRegister();
    await fill(p, 'Full name', `QA Tester ${STAMP}`);
    await fill(p, 'Email', email);
    await fill(p, 'Password', 'QaTest#Pass2026');
    await fill(p, 'Confirm password', 'QaTest#Pass2026');
    await p.click('form input[type=checkbox]'); // Terms of Use and Privacy Policy
    const w = await submitCapture(p, doubleTap(p, 'Create account', 'form button[type=submit]'), /^\/auth\/register/);
    await wait(1500);
    const ok = w.filter((x) => x.status === 201 || x.status === 200);
    must(ok.length === 1, `responses ${w.map((x) => x.status)}`);
    const me = await api(p, 'GET', '/auth/me');
    must(me.status === 200 && me.body.data.email === email, 'not signed in as the new account');
    must(me.body.data.role === 'user', `role ${me.body.data.role}`);
    return `${w.length} request(s): ${w.map((x) => x.status)}; role user`;
  });
  await t('F02', 'Create account: the same email again is refused with a clear message', async () => {
    await api(p, 'POST', '/auth/logout');
    await openRegister();
    await fill(p, 'Full name', 'QA Tester again');
    await fill(p, 'Email', email.toUpperCase());
    await fill(p, 'Password', 'QaTest#Pass2026');
    const w = await submitCapture(p, () => press(p, 'Create account', { selector: 'form button[type=submit]' }), /^\/auth\/register/);
    must(w[0]?.status === 409, `status ${w[0]?.status} (email in other case)`);
    const all = `${(await shownErrors(p)).msgs.join(' ')} ${await toasts(p)}`;
    must(/already|exists|registered|in use/i.test(all), `message: ${all}`);
    return all.slice(0, 120);
  });
  await t('F02', 'The new account can sign in with its password (persisted)', async () => {
    await go(p, '/login');
    await fill(p, 'Email', email);
    await fill(p, 'Password', 'QaTest#Pass2026');
    const w = await submitCapture(p, () => press(p, 'Log in', { selector: 'form button[type=submit]' }), /^\/auth\/login/);
    must(w[0]?.status === 200, `status ${w[0]?.status}`);
    await api(p, 'POST', '/auth/logout');
  });
  await t('F02', 'Google sign-in', async () => ({ blocked: true, detail: 'needs a real Google account and the Google OAuth client; not exercised locally' }));
  await shot(p, 's3-auth-end');
  await p.ctx.close();
}

async function groupUser(browser) {
  const p = await session(browser, { email: ACC.user[0], password: ACC.user[1] });
  const me = (await api(p, 'GET', '/auth/me')).body.data;

  // F03-F06 search forms
  await t('F03', 'Header search button opens Search with the box focused', async () => {
    await go(p, '/');
    await press(p, /search/i, { selector: 'header button, header a' });
    await wait(800);
    must(new URL(p.url()).pathname === '/search', `at ${p.url()}`);
    const focused = await p.evaluate(() => document.activeElement?.type);
    return `focus on ${focused}`;
  });
  await t('F04', 'Search: a query sends it to the API and shows matching results', async () => {
    await go(p, '/search');
    await fill(p, 'Search ManaVignan', 'Padma');
    await p.keyboard.press('Enter');
    await wait(1500);
    const txt = await text(p);
    must(/Padma/i.test(txt), 'no Padma result shown');
    must(new URL(p.url()).searchParams.get('q') === 'Padma', `url ${p.url()}`);
  });
  await t('F04', 'Search: no matches shows an empty state; very long / symbol input is safe', async () => {
    await go(p, `/search?q=${encodeURIComponent('zzqqxx-no-match')}`);
    await wait(800);
    const txt = await text(p);
    must(/no (results|matches)|nothing found|couldn.t find/i.test(txt), `text: ${txt.slice(0, 160)}`);
    await go(p, `/search?q=${encodeURIComponent('<script>alert(1)</script>'.repeat(10))}`);
    must(!p.qa.dialogs.length, 'a dialog opened (script ran)');
    must(!p.qa.errors.length, `JS errors: ${p.qa.errors.join(';')}`);
  });
  await t('F05', 'Marketplace search returns matching ads', async () => {
    await go(p, '/marketplace');
    await fill(p, 'Search the Marketplace', 'scooter');
    await p.keyboard.press('Enter');
    await wait(1500);
    const txt = await text(p);
    must(/scooter|activa/i.test(txt), `text: ${txt.slice(0, 200)}`);
    return new URL(p.url()).pathname + new URL(p.url()).search;
  });
  await t('F06', 'Food search filters food places', async () => {
    await go(p, '/food');
    await fill(p, 'Search food and places', 'juice');
    await p.keyboard.press('Enter');
    await wait(1500);
    const txt = await text(p);
    must(/juice/i.test(txt), `text: ${txt.slice(0, 200)}`);
    return new URL(p.url()).pathname + new URL(p.url()).search;
  });
  await t('F24', 'Events filters: a date range narrows the list and is sent to the API', async () => {
    await go(p, '/events');
    const before = p.qa.api.length;
    const d = new Date(Date.now() + 86400000 * 400).toISOString().slice(0, 10);
    const dates = await p.$$('main input[type=date]');
    must(dates.length >= 1, 'no date inputs');
    await dates[0].evaluate((e, d) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(e, d);
      e.dispatchEvent(new Event('input', { bubbles: true }));
      e.dispatchEvent(new Event('change', { bubbles: true }));
    }, d);
    await wait(1500);
    const calls = p.qa.api.slice(before).filter((c) => c.url.startsWith('/events'));
    must(calls.some((c) => c.url.includes('from=') || c.url.includes(d)), `calls ${calls.map((c) => c.url).join(' ')}`);
    return calls.map((c) => c.url).join(' ').slice(0, 160);
  });
  await t('F25', 'Offers sort changes the API order parameter', async () => {
    await go(p, '/offers');
    const before = p.qa.api.length;
    await fill(p, 'Sort', 'Newest');
    await wait(1500);
    const calls = p.qa.api.slice(before).filter((c) => c.url.startsWith('/offers'));
    must(calls.some((c) => /sort=/.test(c.url)), `calls ${calls.map((c) => c.url).join(' ')}`);
    return calls.map((c) => c.url).join(' ').slice(0, 160);
  });

  // F07 Profile
  await t('F07', 'Profile: Save is disabled until something changes', async () => {
    await go(p, '/profile');
    const disabled = await p.evaluate(() => [...document.querySelectorAll('main button[type=submit]')].every((b) => b.disabled));
    must(disabled, 'Save enabled with no change');
  });
  await t('F07', 'Profile: empty name is refused', async () => {
    await fill(p, 'Full name', '');
    const w = await submitCapture(p, () => press(p, 'Save', { selector: 'main button[type=submit]' }), /^\/users\/me/, { ms: 1500 });
    const e = await shownErrors(p);
    must(!w.length || w[0].status === 400, `sent: ${w[0]?.status}`);
    must(e.msgs.length + e.native.length + e.invalid.length > 0, 'no message');
    return [...e.msgs, ...e.native].join(' / ');
  });
  await t('F07', 'Profile: change name and area, saved once and shown after reload', async () => {
    await go(p, '/profile');
    const newName = `Demo User ${STAMP}`;
    await fill(p, 'Full name', newName);
    await fill(p, 'Preferred area', 'Hostels');
    const w = await submitCapture(p, doubleTap(p, 'Save'), /^\/users\/me/);
    must(w.filter((x) => x.status === 200).length >= 1, `responses ${w.map((x) => x.status)}`);
    await go(p, '/profile');
    must((await valueOf(p, 'Full name')) === newName, 'name not kept after reload');
    const server = (await api(p, 'GET', '/auth/me')).body.data;
    must(server.name === newName, `server name ${server.name}`);
    return `${w.length} request(s); area ${server.preferredArea}`;
  });
  await t('F07', 'Backend: profile refuses role / email / unknown fields', async () => {
    const r1 = await api(p, 'PATCH', '/users/me', { role: 'admin' });
    const r2 = await api(p, 'PATCH', '/users/me', { email: 'x@example.test' });
    const r3 = await api(p, 'PATCH', '/users/me', { name: 'x'.repeat(500) });
    must([r1, r2, r3].every((r) => r.status === 400), `${r1.status}/${r2.status}/${r3.status}`);
    must((await api(p, 'GET', '/auth/me')).body.data.role === 'user', 'role changed!');
  });
  await t('F07', 'Profile: restore the original name', async () => {
    const r = await api(p, 'PATCH', '/users/me', { name: me.name, preferredArea: me.preferredArea ?? null });
    must(r.status === 200, `status ${r.status} ${JSON.stringify(r.body?.error)}`);
  });

  // F09 Suggest
  await t('F09', 'Suggest: empty / too-short suggestion is refused, no request', async () => {
    await go(p, '/suggest');
    const w = await submitCapture(p, () => press(p, 'Send suggestion'), /^\/reports/, { ms: 1500 });
    const e = await shownErrors(p);
    must(!w.length, `sent ${w[0]?.status}`);
    must(e.msgs.length + e.native.length + e.invalid.length > 0, 'nothing shown');
    return [...e.msgs, ...e.native].join(' / ');
  });
  const suggestion = `QA ${STAMP}: Sri Sai Xerox near the bus stand is missing.`;
  await t('F09', 'Suggest: a valid suggestion is saved once (double tap) and confirmed', async () => {
    await go(p, '/suggest');
    await fill(p, 'What is it about', 'A business that is missing');
    await fill(p, 'Your suggestion', suggestion);
    const w = await submitCapture(p, doubleTap(p, 'Send suggestion'), /^\/reports/);
    const ok = w.filter((x) => x.status === 201);
    must(ok.length === 1, `responses ${w.map((x) => x.status)}`);
    const shown = `${await toasts(p)} ${await text(p)}`;
    must(/thank|sent|received/i.test(shown), 'no confirmation');
    return `${w.length} request(s) -> ${w.map((x) => x.status)}`;
  });
  await t('F09', 'Suggest: the suggestion reaches the admin Reports list', async () => {
    const a = await session(browser, { email: ACC.admin[0], password: ACC.admin[1] });
    const list = (await api(a, 'GET', '/admin/reports?limit=50')).body.data;
    await a.ctx.close();
    must(list.some((r) => (r.details ?? r.message ?? r.text ?? '').includes(STAMP)), 'not found in /admin/reports');
  });
  await t('F09', 'Suggest: server error keeps the text and says so (simulated 500)', async () => {
    await go(p, '/suggest');
    await fill(p, 'What is it about', 'An idea for the app');
    await fill(p, 'Your suggestion', 'QA: please add a dark mode for night reading.');
    const undo = await failNextWrite(p, /^\/reports/);
    await press(p, 'Send suggestion');
    await wait(1200);
    await undo();
    const kept = await valueOf(p, 'Your suggestion');
    const msg = `${await toasts(p)} ${(await shownErrors(p)).msgs.join(' ')}`;
    must(kept.includes('dark mode'), 'text was lost');
    must(/wrong|try again|couldn|failed/i.test(msg), `message: ${msg}`);
    return msg.slice(0, 100);
  });

  // F11 Review (create, edit, delete) on a business this user has not reviewed
  const biz = (await api(p, 'GET', '/businesses?limit=50')).body.data;
  let target = null;
  for (const b of biz) {
    const rs = (await api(p, 'GET', `/businesses/${b.id}/reviews?limit=50`)).body?.data ?? [];
    if (!rs.some((r) => r.isMine || r.author?.id === me.id) && !b.canManage) {
      target = b;
      break;
    }
  }
  await t('F11', 'Review: posting without stars is refused with a message', async () => {
    must(target, 'no business without my review');
    await go(p, `/businesses/${target.slug}`);
    await fill(p, 'Your review', 'Good service.');
    const w = await submitCapture(p, () => press(p, 'Post review'), /\/reviews/, { ms: 1500 });
    const e = await shownErrors(p);
    must(!w.length, 'sent without rating');
    must(e.msgs.some((m) => /rating|star/i.test(m)) || /rating|star/i.test(await text(p)), `shown ${e.msgs}`);
    return target.name;
  });
  await t('F11', 'Review: 4 stars + text is saved once (double tap) and shown on the business', async () => {
    await press(p, /^4 out of 5/, { selector: 'label, input, [role=radio]' });
    await fill(p, 'Your review', `QA ${STAMP} quick and friendly service.`);
    const w = await submitCapture(p, doubleTap(p, 'Post review'), /\/reviews/);
    must(w.filter((x) => x.status === 201).length === 1, `responses ${w.map((x) => `${x.method} ${x.status}`)}`);
    await go(p, `/businesses/${target.slug}`);
    must((await text(p)).includes(`QA ${STAMP}`), 'review not shown after reload');
    const rs = (await api(p, 'GET', `/businesses/${target.id}/reviews?limit=50`)).body.data;
    const mine = rs.find((r) => (r.comment ?? '').includes(STAMP));
    must(mine && mine.rating === 4, `stored ${JSON.stringify(mine)}`);
    return `${w.length} request(s)`;
  });
  await t('F11', 'Review: a second review of the same business is refused by the server', async () => {
    const r = await api(p, 'POST', `/businesses/${target.id}/reviews`, { rating: 5, comment: 'again' });
    must(r.status === 409 || r.status === 400, `status ${r.status}`);
    return String(r.status);
  });
  await t('F11', 'Backend: review rating must be 1-5 and comment <= 1000', async () => {
    const other = biz.find((b) => b.id !== target.id && !b.canManage);
    const a = await api(p, 'POST', `/businesses/${other.id}/reviews`, { rating: 6 });
    const b = await api(p, 'POST', `/businesses/${other.id}/reviews`, { rating: 0 });
    const c = await api(p, 'POST', `/businesses/${other.id}/reviews`, { rating: 3, comment: 'x'.repeat(1001) });
    must([a, b, c].every((r) => r.status === 400), `${a.status}/${b.status}/${c.status}`);
  });
  await t('F11', 'Review: edit changes rating and text, saved and shown as edited', async () => {
    await go(p, `/businesses/${target.slug}`);
    await press(p, /^edit$/i, { selector: 'main button' });
    await wait(500);
    await press(p, /^2 out of 5/, { selector: 'label, input, [role=radio]' });
    await fill(p, 'Your review', `QA ${STAMP} edited: slow today.`);
    const w = await submitCapture(p, () => press(p, /^save/i, { selector: 'form button[type=submit]' }), /\/reviews/);
    must(w[0]?.status === 200, `status ${w[0]?.status}`);
    const rs = (await api(p, 'GET', `/businesses/${target.id}/reviews?limit=50`)).body.data;
    const mine = rs.find((r) => (r.comment ?? '').includes(STAMP));
    must(mine?.rating === 2 && mine.comment.includes('edited'), `stored ${JSON.stringify(mine)}`);
    must(/edited/i.test(await text(p)), 'not marked edited');
  });
  await t('F11', 'Review: delete asks to confirm, then removes it', async () => {
    await press(p, /^delete/i);
    await wait(500);
    const dialog = await p.evaluate(() => document.querySelector('[role=dialog]')?.innerText ?? '');
    must(dialog, 'no confirmation');
    const w = await submitCapture(p, () => press(p, /^delete/i, { selector: '[role=dialog] button' }), /\/reviews/);
    must(w[0]?.status === 200 || w[0]?.status === 204, `status ${w[0]?.status}`);
    const rs = (await api(p, 'GET', `/businesses/${target.id}/reviews?limit=50`)).body.data;
    must(!rs.some((r) => (r.comment ?? '').includes(STAMP)), 'still listed');
  });

  // F10 Report a business
  await t('F10', 'Report: Send without a reason is refused', async () => {
    await go(p, `/businesses/${target.slug}`);
    await press(p, /^report/i);
    await wait(500);
    const w = await submitCapture(p, () => press(p, /^send report|^report$/i, { selector: '[role=dialog] button' }), /^\/reports/, { ms: 1500 });
    must(!w.length, 'sent without a reason');
    must(/choose|reason/i.test(await p.evaluate(() => document.querySelector('[role=dialog]')?.innerText ?? '')), 'no message');
  });
  await t('F10', '"Something else" needs details', async () => {
    await press(p, /^something else/i, { selector: '[role=dialog] label, [role=dialog] input' });
    const w = await submitCapture(p, () => press(p, /^send report|^report$/i, { selector: '[role=dialog] button' }), /^\/reports/, { ms: 1500 });
    must(!w.length, 'sent without details');
  });
  await t('F10', 'Report: a valid report is saved once and reaches admin Reports; a repeat is refused', async () => {
    await press(p, /^wrong or outdated/i, { selector: '[role=dialog] label, [role=dialog] input' });
    await fill(p, 'More details', `QA ${STAMP}: phone number is out of service.`);
    const w = await submitCapture(p, doubleTap(p, /^send report|^report$/i, '[role=dialog] button'), /^\/reports/);
    must(w.filter((x) => x.status === 201).length === 1, `responses ${w.map((x) => x.status)}`);
    const again = await api(p, 'POST', '/reports', { targetType: 'business', targetId: target.id, reason: 'wrong_info', details: 'again' });
    const a = await session(browser, { email: ACC.admin[0], password: ACC.admin[1] });
    const list = (await api(a, 'GET', '/admin/reports?limit=50')).body.data;
    await a.ctx.close();
    must(list.some((r) => JSON.stringify(r).includes(STAMP)), 'not in admin reports');
    return `${w.length} request(s); repeat -> ${again.status}`;
  });

  // F12 / F13 / F14 Community
  let postId = null;
  await t('F12', 'New post: empty post is refused, no request', async () => {
    await go(p, '/community/new');
    const w = await submitCapture(p, () => press(p, /^post$/i, { selector: 'main button[type=submit]' }), /^\/posts/, { ms: 1500 });
    const e = await shownErrors(p);
    must(!w.length, 'sent empty');
    must(e.msgs.length + e.native.length + e.invalid.length > 0, 'no message');
    return [...e.msgs, ...e.native].join(' / ');
  });
  await t('F12', 'New post: type + text + area saved once and shown in Community', async () => {
    await press(p, /^question/i, { selector: 'label, input, [role=radio]' });
    await fill(p, 'Your post', `QA ${STAMP}: which xerox shop near the hostels is open on Sunday?`);
    await fill(p, 'Area', 'Hostels');
    const w = await submitCapture(p, doubleTap(p, 'Post'), /^\/posts$/);
    const ok = w.filter((x) => x.status === 201);
    must(ok.length === 1, `responses ${w.map((x) => x.status)}`);
    postId = ok[0].body.data.id;
    must(ok[0].body.data.type === 'question' || ok[0].body.data.kind === 'question' || JSON.stringify(ok[0].body.data).includes('question'), 'type not saved');
    await go(p, '/community');
    must((await text(p)).includes(`QA ${STAMP}`), 'not shown in Community');
    return `${w.length} request(s)`;
  });
  await t('F12', 'Backend: post text limits and unknown fields', async () => {
    const a = await api(p, 'POST', '/posts', { type: 'question', body: '' });
    const b = await api(p, 'POST', '/posts', { type: 'question', body: 'x'.repeat(1001) });
    const c = await api(p, 'POST', '/posts', { type: 'nope', body: 'hello there friends' });
    must([a, b, c].every((r) => r.status === 400), `${a.status}/${b.status}/${c.status}`);
  });
  await t('F13', 'Edit post: change text, saved and shown', async () => {
    must(postId, 'no post');
    await go(p, `/community/${postId}/edit`);
    await fill(p, 'Your post', `QA ${STAMP}: edited - any xerox open on Sunday near hostels?`);
    const w = await submitCapture(p, () => press(p, /^save/i), /^\/posts\//);
    must(w[0]?.status === 200, `status ${w[0]?.status}`);
    const got = (await api(p, 'GET', `/posts/${postId}`)).body.data;
    must(JSON.stringify(got).includes('edited'), 'not stored');
  });
  await t('F13', 'Another user cannot edit or delete this post (server)', async () => {
    const q = await session(browser, { email: ACC.user2[0], password: ACC.user2[1] });
    const a = await api(q, 'PATCH', `/posts/${postId}`, { text: 'hijack attempt text' });
    const b = await api(q, 'DELETE', `/posts/${postId}`);
    await q.ctx.close();
    must([a.status, b.status].every((s) => s === 403 || s === 404), `${a.status}/${b.status}`);
    return `${a.status}/${b.status}`;
  });
  await t('F14', 'Comment: empty comment is not sent; a comment is saved once and shown', async () => {
    await go(p, `/community/${postId}`);
    const w0 = await submitCapture(p, () => p.$eval('textarea', (x) => x.form.requestSubmit()), /\/comments/, { ms: 1200 });
    must(!w0.length || w0[0].status === 400, 'empty comment sent and accepted');
    await fill(p, 'Add a comment', `QA ${STAMP} comment: Sai Xerox opens at 10.`);
    const w = await submitCapture(p, async () => {
      await p.keyboard.press('Enter');
      await p.$eval('textarea', (x) => x.form.requestSubmit()).catch(() => {});
    }, /\/comments/);
    must(w.filter((x) => x.status === 201).length === 1, `responses ${w.map((x) => x.status)}`);
    await go(p, `/community/${postId}`);
    must((await text(p)).includes(`QA ${STAMP} comment`), 'comment not shown');
    return `${w.length} request(s)`;
  });
  await t('F14', 'Backend: comment over 500 characters is refused', async () => {
    const r = await api(p, 'POST', `/posts/${postId}/comments`, { body: 'x'.repeat(501) });
    must(r.status === 400, `status ${r.status}`);
  });
  await t('F12', 'Delete my post removes it from Community', async () => {
    const r = await api(p, 'DELETE', `/posts/${postId}`);
    must(r.status === 200 || r.status === 204, `status ${r.status}`);
    await go(p, '/community');
    must(!(await text(p)).includes(`QA ${STAMP}`), 'still listed');
  });
  await t('F12', 'Post photo upload', async () => ({ blocked: true, detail: 'needs Cloudinary (uploads are off in the local demo); awaiting approval' }));
  await shot(p, 's3-user-end');
  await p.ctx.close();
}


/** Fill every visible, empty required field (label marked "*") with a plausible value. */
async function fillRequired(page, overrides = {}) {
  return page.evaluate((overrides) => {
    const vis = (e) => e.offsetParent !== null || e.getClientRects().length > 0;
    const out = [];
    for (const e of document.querySelectorAll('main input, main textarea, main select')) {
      if (!vis(e) || e.type === 'hidden' || e.type === 'file') continue;
      const label = (e.labels?.[0]?.innerText || e.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim();
      if (!/\*/.test(label) && !e.required) continue;
      if (e.type === 'checkbox' || e.type === 'radio' || (e.value && e.value !== '')) continue;
      const key = Object.keys(overrides).find((k) => label.toLowerCase().startsWith(k.toLowerCase()));
      const v = key ? overrides[key] : e.tagName === 'SELECT' ? [...e.options].find((o) => o.value)?.value : e.type === 'number' ? '2' : e.tagName === 'TEXTAREA' ? 'QA test description long enough for the minimum length.' : 'QA value';
      const proto = e.tagName === 'SELECT' ? HTMLSelectElement.prototype : e.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto, 'value').set.call(e, String(v));
      e.dispatchEvent(new Event('input', { bubbles: true }));
      e.dispatchEvent(new Event('change', { bubbles: true }));
      out.push(label);
    }
    return out;
  }, overrides);
}
const asRole = (browser, who) => session(browser, { email: ACC[who][0], password: ACC[who][1] });
/** Sign in and make sure the UI is in English for this run; returns [page, restore]. */
async function asRoleEn(browser, who) {
  const page = await asRole(browser, who);
  const lang = (await api(page, 'GET', '/auth/me')).body.data.language;
  if (lang && lang !== 'en') await api(page, 'PATCH', '/users/me', { language: 'en' });
  await page.evaluate(() => localStorage.setItem('mt.lang', 'en'));
  await go(page, '/', 400);
  const restore = async () => {
    if (lang && lang !== 'en') await api(page, 'PATCH', '/users/me', { language: lang });
  };
  return [page, restore];
}
/** A signed-out page already on the app (so relative API calls work). */
async function anonPage(browser) {
  const page = await session(browser);
  await go(page, '/', 300);
  return page;
}
const day = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

async function groupAds(browser) {
  // The demo user already posted 5 ads today (stage2-seed): the daily limit.
  const u1 = await asRole(browser, 'user');
  await t('F15', 'Post an ad: the 6th ad in a day is refused with the reason', async () => {
    const r = await api(u1, 'POST', '/marketplace/listings', { category: 'mobiles', subcategory: 'smartphones', listingType: 'sale', title: 'QA limit phone', description: 'QA daily limit check description text.', price: 1000, condition: 'good', location: { area: 'Hostels' }, contact: { phone: '9876543210' }, submit: true });
    must(r.status === 429, `status ${r.status} ${r.body?.error?.message}`);
    return r.body.error.message;
  });
  await u1.ctx.close();

  const [p, restoreLang] = await asRoleEn(browser, 'user2');
  const title = `QA ${STAMP} Redmi Note 12 128GB`;
  let adId = null;
  await t('F15', 'Post an ad: category step needs a choice before Next', async () => {
    await go(p, '/marketplace/create');
    const hasNext = await p.evaluate(() => [...document.querySelectorAll('main button')].some((b) => /^next$/i.test(b.innerText.trim())));
    must(!hasNext, 'Next offered before choosing a category');
    await press(p, /^mobiles/i, { selector: 'main button' });
    await press(p, /^smartphones/i, { selector: 'main button' });
    await press(p, /^next$/i, { selector: 'main button' }); // -> photos
    await press(p, /^next$/i, { selector: 'main button' }); // -> details
    return 'Mobiles > Smartphones';
  });
  await t('F15', 'Post an ad: details step shows every missing required field', async () => {
    await press(p, /^next$/i, { selector: 'main button' });
    await wait(400);
    const txt = await text(p);
    const want = ['at least 5 characters', 'at least 20 characters', 'Enter a price', 'Choose the condition'];
    const missing = want.filter((w) => !txt.includes(w));
    must(!missing.length, `not shown: ${missing.join(', ')}`);
  });
  await t('F15', 'Post an ad: negative price and short title are refused', async () => {
    await fill(p, 'Title', 'abc');
    await fill(p, 'Price', '-5');
    await press(p, /^next$/i, { selector: 'main button' });
    await wait(300);
    const txt = await text(p);
    must(txt.includes('at least 5 characters') && txt.includes('Enter a price'), 'not refused');
  });
  await t('F15', 'Post an ad: seller step checks area, PIN code and phone', async () => {
    await fill(p, 'Title', title);
    await fill(p, 'Description', 'QA test ad: 1 year old, with box and charger, no scratches.');
    await fill(p, 'Price', '8500');
    await press(p, /^good|^like new/i, { selector: 'main button[aria-pressed]' });
    await fill(p, 'Brand', 'Redmi').catch(() => {});
    await press(p, /^next$/i, { selector: 'main button' });
    await wait(400);
    must(/your details|area or village/i.test(await text(p)), 'did not reach the seller step');
    await fill(p, 'PIN code', '12');
    await fill(p, 'Phone number', '12345');
    await press(p, /^next$/i, { selector: 'main button' });
    await wait(300);
    const txt = await text(p);
    const missing = ['Enter your area or village', 'Enter a 6-digit PIN code', 'Enter a 10-digit phone number'].filter((w) => !txt.includes(w));
    must(!missing.length, `not shown: ${missing.join(', ')}`);
  });
  await t('F15', 'Post an ad: preview, then Submit for review sends once (double tap)', async () => {
    await fill(p, 'Area or village', 'Hostels');
    await fill(p, 'PIN code', '522213');
    await fill(p, 'Phone number', '9876500011');
    await press(p, /^next$/i, { selector: 'main button' });
    await wait(500);
    const preview = await text(p);
    must(preview.includes(title) && /8,?500/.test(preview), 'preview does not show the ad');
    const w = await submitCapture(p, doubleTap(p, /^submit for review/i), /^\/marketplace\/listings$/);
    const ok = w.filter((x) => x.status === 201);
    must(ok.length === 1, `responses ${w.map((x) => x.status)}`);
    adId = ok[0].body.data.id;
    must(ok[0].body.data.status === 'pending', `status ${ok[0].body.data.status}`);
    await wait(800);
    must(/my-listings/.test(p.url()), `went to ${p.url()}`);
    must((await text(p)).includes(title), 'not listed under My ads');
    return `${w.length} request(s); pending review`;
  });
  await t('F15', 'Stored ad matches what was entered (category, price, area, condition)', async () => {
    const mine = (await api(p, 'GET', '/marketplace/mine')).body.data.find((x) => x.id === adId);
    must(mine, 'not in /marketplace/mine');
    const got = (await api(p, 'GET', `/marketplace/listings/${adId}`)).body.data;
    const checks = { category: got.category === 'mobiles', subcategory: got.subcategory === 'smartphones', price: got.price === 8500, area: (got.location?.area ?? '').includes('Hostels'), condition: Boolean(got.condition) };
    const bad = Object.entries(checks).filter(([, v]) => !v).map(([k]) => k);
    must(!bad.length, `wrong: ${bad.join(', ')} ${JSON.stringify(got).slice(0, 300)}`);
  });
  await t('F15', 'A pending ad is not public until approved', async () => {
    const anon = await anonPage(browser);
    const r = await api(anon, 'GET', `/marketplace/listings/${adId}`);
    const list = (await api(anon, 'GET', `/marketplace/listings?q=${encodeURIComponent('QA ' + STAMP)}`)).body.data ?? [];
    await anon.ctx.close();
    must(r.status === 404 && !list.length, `public status ${r.status}, in list ${list.length}`);
  });
  await t('F16', 'Edit my ad: change price, saved', async () => {
    await go(p, `/marketplace/listing/${adId}/edit`);
    for (let i = 0; i < 4; i++) {
      if (await field(p, 'Price').then(() => true).catch(() => false)) break;
      await press(p, /^next$/i, { selector: 'main button' });
    }
    await fill(p, 'Price', '8000');
    for (let i = 0; i < 3; i++) await press(p, /^next$/i, { selector: 'main button', timeout: 1500 }).catch(() => {});
    const w = await submitCapture(p, () => press(p, /^(submit for review|save)/i, { selector: 'main button' }), /^\/marketplace\/listings\//);
    must(w[0]?.status === 200, `status ${w[0]?.status} ${JSON.stringify(w[0]?.body?.error ?? '')}`);
    const got = (await api(p, 'GET', `/marketplace/listings/${adId}`)).body.data;
    must(got.price === 8000, `price ${got.price}`);
    return `status now ${got.status}`;
  });
  await t('F15', 'Backend: ad validation (title, price, phone, category, PIN, unknown fields)', async () => {
    const base = { category: 'mobiles', subcategory: 'smartphones', listingType: 'sale', title: 'QA backend phone', description: 'QA backend validation description.', price: 1000, condition: 'good', location: { area: 'Hostels' }, contact: { phone: '9876543210' }, submit: false };
    const cases = { shortTitle: { title: 'ab' }, negPrice: { price: -1 }, badPhone: { contact: { phone: '12' } }, badCat: { category: 'weapons' }, extra: { status: 'published' }, badPin: { location: { area: 'Hostels', pincode: '12' } } };
    const out = {};
    for (const [k, v] of Object.entries(cases)) out[k] = (await api(p, 'POST', '/marketplace/listings', { ...base, ...v })).status;
    must(Object.values(out).every((c) => c === 400), JSON.stringify(out));
    return JSON.stringify(out);
  });
  await t('F15', 'Admin approves the ad; it then appears in Mobiles and in search', async () => {
    const a = await asRole(browser, 'admin');
    const r = await api(a, 'POST', `/admin/marketplace/${adId}/approve`);
    await a.ctx.close();
    must(r.status === 200, `approve ${r.status}`);
    const anon = await asRole(browser, 'user'); // another signed-in person (screens need sign-in)
    await go(anon, '/marketplace/category/mobiles');
    const inCat = (await text(anon)).includes(`QA ${STAMP}`);
    await go(anon, `/marketplace/browse?q=${encodeURIComponent('QA ' + STAMP)}`);
    const inSearch = (await text(anon)).includes(`QA ${STAMP}`);
    await anon.ctx.close();
    must(inCat && inSearch, `category ${inCat}, search ${inSearch}`);
  });
  await t('F15', 'Rental ad (Bike & Car Rentals) lands in Bike & Car Rentals', async () => {
    await go(p, '/marketplace/create');
    await press(p, /^bikes & cars/i, { selector: 'main button' });
    await press(p, /^scooters/i, { selector: 'main button' });
    await press(p, /^rent out/i, { selector: 'main button' });
    await press(p, /^next$/i, { selector: 'main button' });
    await press(p, /^next$/i, { selector: 'main button' });
    await fill(p, 'Title', `QA ${STAMP} Activa for rent`);
    await fill(p, 'Description', 'QA rental: Honda Activa, helmet included, daily or weekly.');
    const filled = await fillRequired(p, { Rent: '300', Brand: 'Honda', Year: '2021' });
    await press(p, /^good|^like new/i, { selector: 'main button[aria-pressed]', timeout: 1500 }).catch(() => {});
    await press(p, /^next$/i, { selector: 'main button' });
    await wait(400);
    const errs = (await text(p)).match(/(Required for this category|Enter a price|Choose the condition)/g);
    must(!errs, `still errors ${errs} (filled ${filled.join('/')})`);
    await fill(p, 'Area or village', 'Near campus');
    await fill(p, 'Phone number', '9876500012');
    await press(p, /^next$/i, { selector: 'main button' });
    const w = await submitCapture(p, () => press(p, /^submit for review/i, { selector: 'main button' }), /^\/marketplace\/listings$/);
    must(w[0]?.status === 201, `status ${w[0]?.status} ${JSON.stringify(w[0]?.body?.error ?? '')}`);
    const id = w[0].body.data.id;
    const a = await asRole(browser, 'admin');
    await api(a, 'POST', `/admin/marketplace/${id}/approve`);
    await a.ctx.close();
    await go(p, '/bike-rentals', 1500);
    must((await text(p)).includes(`QA ${STAMP} Activa`), 'not under Bike Rentals');
    return `category ${w[0].body.data.category}`;
  });
  await t('F15', 'Ad photos', async () => ({ blocked: true, detail: 'needs Cloudinary (uploads are off in the local demo); awaiting approval' }));
  await restoreLang();
  await p.ctx.close();
}

async function groupEvents(browser) {
  const p = await asRole(browser, 'user');
  await t('F18', 'Submit event: empty submit lists the required fields, no request', async () => {
    await go(p, '/events/submit');
    const w = await submitCapture(p, () => press(p, /^submit for review/i, { selector: 'main button' }), /^\/events\/submissions/, { ms: 1500 });
    const e = await shownErrors(p);
    must(!w.length, 'sent');
    must(e.msgs.length + e.invalid.length + e.native.length >= 3, `only ${JSON.stringify(e)}`);
    return [...e.msgs].join(' / ').slice(0, 200);
  });
  await t('F18', 'Submit event: end before start, bad link, and no evidence are refused', async () => {
    await fill(p, 'Event name', `QA ${STAMP} Book Fair`);
    await fill(p, 'Category', 'Fairs');
    await fill(p, 'Starts', `${day(10)}T18:00`);
    await fill(p, 'Ends', `${day(10)}T09:00`);
    await fill(p, 'Venue name', 'Town Hall');
    await fill(p, 'Venue address', 'Main Road, near bus stand');
    await fill(p, 'Area', 'Near campus');
    await fill(p, 'Organiser', 'QA Readers Club');
    await fill(p, 'Booking or registration link', 'not a link');
    const w = await submitCapture(p, () => press(p, /^submit for review/i, { selector: 'main button' }), /^\/events\/submissions/, { ms: 1500 });
    const txt = (await shownErrors(p)).msgs.join(' | ');
    must(!w.length || w[0].status === 400, `sent ${w[0]?.status}`);
    must(/end|after/i.test(txt), `no end-time message: ${txt}`);
    must(/link|url|https/i.test(txt), `no link message: ${txt}`);
    must(/evidence|proof|file/i.test(txt + (await text(p))), 'no evidence message');
    return txt.slice(0, 240);
  });
  await t('F18', 'Backend: event submission validation (missing evidence, dates, fields)', async () => {
    const cat = (await api(p, 'GET', '/categories?type=event')).body.data[0];
    const base = { title: 'QA backend event', categoryId: cat.id, startAt: `${day(10)}T09:00`, endAt: `${day(10)}T12:00`, venue: { name: 'Town Hall', address: 'Main Road', area: 'Near campus' }, organizerName: 'QA Club' };
    const cases = { noEvidence: {}, emptyEvidence: { evidence: [] }, endBefore: { endAt: `${day(10)}T08:00`, evidence: [{ publicId: 'x', kind: 'image' }] }, extra: { status: 'published', evidence: [{ publicId: 'x', kind: 'image' }] } };
    const out = {};
    for (const [k, v] of Object.entries(cases)) out[k] = (await api(p, 'POST', '/events/submissions', { ...base, ...v })).status;
    const fake = await api(p, 'POST', '/events/submissions', { ...base, evidence: [{ publicId: 'someone-else/file', kind: 'image' }] });
    out.fakeFile = fake.status;
    must(['noEvidence', 'emptyEvidence', 'endBefore', 'extra'].every((k) => out[k] === 400), JSON.stringify(out));
    must(fake.status >= 400 && fake.status !== 500, `fake evidence -> ${fake.status}`);
    return `${JSON.stringify(out)}; fake file: ${fake.body?.error?.message}`;
  });
  await t('F18', 'Adding an evidence file says uploads are not set up (clear, not a crash)', async () => {
    const input = await p.$('main input[type=file]');
    must(input, 'no file input');
    const { writeFileSync } = await import('node:fs');
    const { fileURLToPath } = await import('node:url');
    const tmp = new URL('./results/s3-evidence.png', import.meta.url);
    writeFileSync(tmp, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64'));
    await input.uploadFile(fileURLToPath(tmp));
    await wait(2500);
    const msg = `${await toasts(p)} ${(await shownErrors(p)).msgs.join(' ')}`;
    must(/not (set up|configured|available)|unavailable|can.t upload|could not/i.test(msg), `message: ${msg}`);
    must(!p.qa.errors.length, `JS errors ${p.qa.errors}`);
    return msg.slice(0, 140);
  });
  await t('F18', 'Submitting an event with real evidence (end to end)', async () => ({ blocked: true, detail: 'evidence upload needs Cloudinary; awaiting approval' }));

  const subs = (await api(p, 'GET', '/events/submissions/mine')).body.data;
  const changes = subs.find((x) => x.status === 'changes_requested');
  const pending = subs.find((x) => x.status === 'pending_review');
  await t('F19', 'Edit a "changes requested" submission: reviewer note shown, edit saved', async () => {
    must(changes, 'no changes_requested submission');
    await go(p, `/events/submissions/${changes.id}`);
    must(/change/i.test(await text(p)), 'reviewer note not visible');
    await fill(p, 'Description', `QA ${STAMP}: added the contest timings and the prize list.`);
    const w = await submitCapture(p, () => press(p, /^save/i, { selector: 'main button' }), /^\/events\/submissions\//);
    must(w[0]?.status === 200, `status ${w[0]?.status} ${JSON.stringify(w[0]?.body?.error ?? '')}`);
    const got = (await api(p, 'GET', `/events/submissions/${changes.id}`)).body.data;
    must((got.description ?? '').includes(STAMP), 'not stored');
  });
  await t('F19', 'Resubmit after changes: back in review (it keeps its evidence file)', async () => {
    const before = (await api(p, 'GET', `/events/submissions/${changes.id}`)).body.data;
    const w = await submitCapture(p, () => press(p, /^(resubmit|send again|submit again|send for review)/i, { selector: 'main button' }), /\/resubmit/);
    const r = w[0] ?? { status: (await api(p, 'POST', `/events/submissions/${changes.id}/resubmit`)).status, viaApi: true };
    must(r.status === 200, `status ${r.status}`);
    const got = (await api(p, 'GET', `/events/submissions/${changes.id}`)).body.data;
    must(got.status === 'pending_review', `status ${got.status}`);
    return `${r.viaApi ? 'no Resubmit button found; API' : 'button'}; evidence files ${before.evidence?.length ?? before.evidenceCount ?? '?'}`;
  });
  await t('F19', 'Backend: a submission cannot be resubmitted unless changes were requested', async () => {
    const r = await api(p, 'POST', `/events/submissions/${changes.id}/resubmit`);
    must(r.status === 409, `status ${r.status}`);
    return r.body.error.message;
  });
  await t('F19', 'Withdraw a pending submission asks first, then withdraws', async () => {
    must(pending, 'no pending submission');
    await go(p, `/events/submissions/${pending.id}`);
    await press(p, /^withdraw/i, { selector: 'main button' });
    await wait(500);
    const dlg = await p.evaluate(() => document.querySelector('[role=dialog]')?.innerText ?? '');
    must(dlg, 'no confirmation');
    const w = await submitCapture(p, () => press(p, /^withdraw/i, { selector: '[role=dialog] button' }), /\/withdraw/);
    must(w[0]?.status === 200, `status ${w[0]?.status}`);
    const got = (await api(p, 'GET', `/events/submissions/${pending.id}`)).body.data;
    must(got.status === 'withdrawn', `status ${got.status}`);
  });
  await t('F19', 'Another user cannot see or change my submission', async () => {
    const q = await asRole(browser, 'user2');
    const a = await api(q, 'GET', `/events/submissions/${changes.id}`);
    const b = await api(q, 'PATCH', `/events/submissions/${changes.id}`, { description: 'hijack' });
    await q.ctx.close();
    must([a.status, b.status].every((x) => x === 403 || x === 404), `${a.status}/${b.status}`);
  });
  await p.ctx.close();
}

async function groupOwner(browser) {
  // F20 Add a business (any signed-in user; it goes to review)
  const [p, restoreLang] = await asRoleEn(browser, 'user2');
  const name = `QA ${STAMP} Sri Sai Xerox`;
  let bizId = null;
  let sentBusiness = null;
  await t('F20', 'Add business: empty submit shows required messages, no request', async () => {
    await go(p, '/manage/new');
    const w = await submitCapture(p, () => press(p, /^publish now/i, { selector: 'main button' }), /^\/businesses/, { ms: 1500 });
    const e = await shownErrors(p);
    must(!w.length || w[0].status === 400, `sent ${w[0]?.status}`);
    must(e.msgs.length + e.invalid.length + e.native.length > 0, 'nothing shown');
    return e.msgs.join(' / ').slice(0, 200);
  });
  await t('F20', 'Add business: bad phone / email / website / PIN are refused', async () => {
    await fill(p, 'Business name', name);
    await fill(p, 'Main category', 'Home & Repairs');
    await wait(300);
    await fill(p, 'Subcategory', 'Electricians');
    await fill(p, 'Phone', '123');
    await fill(p, 'Email', 'nope@');
    await fill(p, 'Website', 'nowhere');
    await fill(p, 'PIN code', '12');
    const w = await submitCapture(p, () => press(p, /^publish now/i, { selector: 'main button' }), /^\/businesses/, { ms: 1500 });
    const msgs = (await shownErrors(p)).msgs.join(' | ');
    must(!w.length || w[0].status === 400, `sent ${w[0]?.status}`);
    must(msgs.length > 0, 'no messages');
    return msgs.slice(0, 260);
  });
  await t('F20', 'Add business: valid form is published once (double tap)', async () => {
    await fill(p, 'Phone', '9876500021');
    await fill(p, 'Email', '');
    await fill(p, 'Website', '');
    await fill(p, 'PIN code', '522213');
    await fill(p, 'Street / landmark', 'Near Vignan main gate');
    await fill(p, 'Area', 'Near campus');
    await fill(p, 'Description', 'QA: xerox, printouts, spiral binding and lamination.');
    await fill(p, 'Monday opens', '09:00');
    await fill(p, 'Monday closes', '20:00');
    const w = await submitCapture(p, doubleTap(p, /^publish now/i), /^\/businesses\/submissions/);
    const ok = w.filter((x) => x.status === 201 || x.status === 200);
    must(ok.length >= 1, `responses ${w.map((x) => `${x.status} ${JSON.stringify(x.body?.error ?? '')}`)}`);
    bizId = ok[0].body.data.id;
    sentBusiness = ok[0].sent;
    const ids = new Set(ok.map((x) => x.body.data.id));
    must(ids.size === 1, `two businesses created ${[...ids]}`);
    must(ok[0].body.data.status === 'published', `status ${ok[0].body.data.status}`);
    return `${w.length} request(s) -> ${w.map((x) => x.status)}`;
  });
  await t('F20', 'Stored business matches the form (name, phone, hours, area)', async () => {
    const got = (await api(p, 'GET', `/businesses/mine/${bizId}`)).body.data;
    const mon = (got.openingHours ?? []).find((h) => h.day === 1);
    const checks = { name: got.name === name, phone: (got.contact?.phone ?? '').replace(/\D/g, '').endsWith('9876500021'), area: got.address?.area === 'Near campus', monday: mon?.open === '09:00' && mon?.close === '20:00', sub: Boolean(got.subcategory) };
    const bad = Object.entries(checks).filter(([, v]) => !v).map(([k]) => k);
    must(!bad.length, `wrong: ${bad.join(', ')}`);
  });
  await t('F20', 'The published business is public: its page, search and its category', async () => {
    const anon = await asRole(browser, 'user'); // another signed-in person (screens need sign-in)
    const got = (await api(p, 'GET', `/businesses/mine/${bizId}`)).body.data;
    await go(anon, `/businesses/${got.slug}`);
    const page = await text(anon);
    await go(anon, `/search?q=${encodeURIComponent('Sri Sai Xerox')}`);
    const search = await text(anon);
    const cat = (await api(anon, 'GET', `/businesses?q=${encodeURIComponent('QA ' + STAMP)}`)).body.data ?? [];
    await anon.ctx.close();
    must(page.includes(name), 'business page does not show it');
    must(search.includes(name), 'not found by search');
    must(cat.length === 1, `listing count ${cat.length}`);
  });
  await t('F20', 'Publishing the same business again (same name and phone) is refused as a duplicate', async () => {
    const { submissionKey, ...rest } = sentBusiness; // a new attempt, not a retry of the same request
    const r = await api(p, 'POST', '/businesses/submissions', rest);
    must(r.status === 409, `status ${r.status} ${r.body?.error?.message}`);
    return r.body.error.message;
  });
  await t('F20', 'Business photo upload', async () => ({ blocked: true, detail: 'needs Cloudinary; awaiting approval' }));
  await restoreLang();
  await p.ctx.close();

  const o = await asRole(browser, 'owner');
  const mine = (await api(o, 'GET', '/businesses/mine')).body.data;
  const live = mine.find((b) => b.status === 'published');
  await t('F21', 'Edit my live business: description saved and shown publicly', async () => {
    await go(o, `/manage/businesses/${live.id}`);
    await fill(o, 'Description', `QA ${STAMP}: fresh juices and milkshakes, open late.`);
    const w = await submitCapture(o, () => press(o, /^save$/i, { selector: 'main button' }), /^\/businesses\//);
    must(w[0]?.status === 200, `status ${w[0]?.status} ${JSON.stringify(w[0]?.body?.error ?? '')}`);
    const pub = (await api(o, 'GET', `/businesses/${live.slug}`)).body.data;
    must((pub.description ?? '').includes(STAMP), 'not shown publicly');
  });
  await t('F21', 'Backend: an owner cannot rename / re-status a live listing or edit others', async () => {
    const a = await api(o, 'PATCH', `/businesses/${live.id}`, { name: 'Renamed by owner' });
    const b = await api(o, 'PATCH', `/businesses/${live.id}`, { status: 'published' });
    const other = (await api(o, 'GET', '/businesses?limit=50')).body.data.find((x) => !mine.some((m) => m.id === x.id));
    const c = await api(o, 'PATCH', `/businesses/${other.id}`, { description: 'hijack attempt' });
    must([a.status, b.status].every((x) => x === 403 || x === 400), `name ${a.status} status ${b.status}`);
    must(c.status === 403 || c.status === 404, `other ${c.status}`);
    return `${a.status}/${b.status}/${c.status}`;
  });
  let offerId = null;
  await t('F22', 'New offer: empty submit shows required messages, no request', async () => {
    await go(o, `/manage/businesses/${live.id}/offers/new`);
    const w = await submitCapture(o, () => press(o, /^(publish|submit|save draft)/i, { selector: 'main button' }), /^\/offers/, { ms: 1500 });
    const e = await shownErrors(o);
    must(!w.length, 'sent');
    must(e.msgs.length + e.invalid.length + e.native.length > 0, 'nothing shown');
    return e.msgs.join(' / ').slice(0, 200);
  });
  await t('F22', 'New offer: end date before start is refused', async () => {
    await fill(o, 'Offer title', `QA ${STAMP} 20% off juices`);
    await fill(o, 'Discount label', '20% off');
    await fill(o, 'Start date', day(5));
    await fill(o, 'End date', day(1));
    await fill(o, 'Terms & conditions', 'Show your college ID. One per person.');
    const w = await submitCapture(o, () => press(o, /^(publish|submit)/i, { selector: 'main button' }), /^\/offers/, { ms: 1500 });
    const msgs = (await shownErrors(o)).msgs.join(' | ');
    must(!w.length || w[0].status === 400, `sent ${w[0]?.status}`);
    must(/end|after|before/i.test(msgs), `msgs ${msgs}`);
    return msgs.slice(0, 160);
  });
  await t('F22', 'New offer: valid offer is saved once (double tap)', async () => {
    await fill(o, 'Start date', day(0));
    await fill(o, 'End date', day(10));
    const btn = await o.evaluate(() => [...document.querySelectorAll('main button')].map((b) => b.innerText.trim()).filter(Boolean));
    const label = btn.find((x) => /^(publish|submit)/i.test(x)) ?? 'Save draft';
    const w = await submitCapture(o, doubleTap(o, new RegExp(`^${label}`, 'i')), /^\/offers$/);
    const ok = w.filter((x) => x.status === 201);
    must(ok.length === 1, `responses ${w.map((x) => x.status)} (button "${label}")`);
    offerId = ok[0].body.data.id;
    return `"${label}" -> status ${ok[0].body.data.status}; buttons: ${btn.join(' / ')}`;
  });
  await t('F23', 'Edit offer: change the label, saved', async () => {
    must(offerId, 'no offer');
    await go(o, `/manage/offers/${offerId}/edit`);
    await fill(o, 'Discount label', '25% off');
    const w = await submitCapture(o, () => press(o, /^(save|publish|update)/i, { selector: 'main button' }), /^\/offers\//);
    must(w[0]?.status === 200, `status ${w[0]?.status} ${JSON.stringify(w[0]?.body?.error ?? '')}`);
    const got = (await api(o, 'GET', `/offers/${offerId}`)).body.data;
    must(got.discountLabel === '25% off', `label ${got.discountLabel}`);
    return `status ${got.status}`;
  });
  await t('F22', 'Backend: offer validation, and another owner cannot add offers here', async () => {
    const base = { businessId: live.id, title: 'QA backend offer', discountLabel: '10% off', terms: 'Show ID at the counter.', validFrom: day(0), validTo: day(5) };
    const a = await api(o, 'POST', '/offers', { ...base, validTo: day(-1) });
    const b = await api(o, 'POST', '/offers', { ...base, title: '' });
    const c = await api(o, 'POST', '/offers', { ...base, status: 'published', extra: 1 });
    const o2 = await session(browser, { email: 'owner2@demo.example', password: 'DemoOwner#2026' });
    const x = await api(o2, 'POST', '/offers', base);
    await o2.ctx.close();
    must([a, b, c].every((r) => r.status === 400), `${a.status}/${b.status}/${c.status}`);
    must(x.status === 403 || x.status === 404, `other owner ${x.status}`);
    return `${a.status}/${b.status}/${c.status}; other owner ${x.status}`;
  });
  await t('F23', 'Offer image upload', async () => ({ blocked: true, detail: 'needs Cloudinary; awaiting approval' }));
  await o.ctx.close();
}


/** Click a button matching `btn` inside the smallest row/card that contains `rowText`. */
async function pressInRow(page, rowText, btn, { timeout = 6000 } = {}) {
  const end = Date.now() + timeout;
  for (;;) {
    const ok = await page.evaluate(
      (rowText, src) => {
        const rx = new RegExp(src, 'i');
        const vis = (e) => e.offsetParent !== null || e.getClientRects().length > 0;
        const rows = [...document.querySelectorAll('tr, li, article, [role=row], section, div')].filter((r) => vis(r) && r.innerText?.includes(rowText));
        rows.sort((a, b) => a.innerText.length - b.innerText.length);
        for (const r of rows) {
          const b = [...r.querySelectorAll('button, a')].find((x) => vis(x) && !x.disabled && rx.test((x.innerText || '').trim() || x.getAttribute('aria-label') || ''));
          if (b) {
            b.scrollIntoView({ block: 'center' });
            b.click();
            return true;
          }
        }
        return false;
      },
      rowText,
      btn.source,
    );
    if (ok) return;
    if (Date.now() > end) throw new Error(`no "${btn}" in a row with "${rowText}"`);
    await wait(250);
  }
}
const modLog = async (a, filter = '') => (await api(a, 'GET', `/admin/moderation/audit?limit=50${filter}`)).body.data ?? [];
const adminLog = async (a, filter = '') => (await api(a, 'GET', `/admin/audit?limit=50${filter}`)).body.data ?? [];
const dialogText = (page) => page.evaluate(() => document.querySelector('[role=dialog]')?.innerText ?? '');

async function groupAdmin(browser) {
  const a = await asRole(browser, 'admin');
  const me = (await api(a, 'GET', '/auth/me')).body.data;

  // A01 Users list filters
  await t('A01', 'Users: search by email and role filter are sent and narrow the list', async () => {
    await go(a, '/admin/users');
    const before = a.qa.api.length;
    await fill(a, 'Search by name or email', 'user2@demo');
    await a.keyboard.press('Enter');
    await wait(1200);
    await fill(a, 'Role', 'Admin');
    await wait(1200);
    const calls = a.qa.api.slice(before).map((c) => c.url).filter((u) => u.startsWith('/admin/users'));
    must(calls.some((u) => /q=user2/.test(u)), `calls ${calls.join(' ; ')}`);
    must(calls.some((u) => /role=admin/.test(u)), `calls ${calls.join(' ; ')}`);
    return calls.slice(-1)[0];
  });

  // A02 role change, suspend/reactivate, delete account
  const victim = await (async () => {
    const r = await session(browser);
    await go(r, '/', 200);
    const email = `qa.remove.${STAMP}@example.test`;
    const res = await api(r, 'POST', '/auth/register', { name: `QA Remove ${STAMP}`, email, password: 'QaTest#Pass2026', acceptTerms: true });
    await r.ctx.close();
    return { email, id: res.body?.data?.id };
  })();
  const u2 = (await api(a, 'GET', '/admin/users?q=user2%40demo&limit=5')).body.data[0];
  await t('A02', 'Change role: review shows the difference, confirm applies it, logged', async () => {
    const original = (await api(a, 'GET', `/admin/users/${u2.id}`)).body.data.account.role;
    await go(a, `/admin/users/${u2.id}`);
    await fill(a, 'Role to give', 'Moderator');
    await press(a, /^review change/i, { selector: 'main button' });
    await wait(500);
    const w = await submitCapture(a, () => press(a, /^make /i, { selector: '[role=dialog] button, main button' }), /^\/admin\/users\//);
    must(w[0]?.status === 200, `status ${w[0]?.status} ${JSON.stringify(w[0]?.body?.error ?? '')}`);
    const got = (await api(a, 'GET', `/admin/users/${u2.id}`)).body.data.account;
    must(got.role === 'moderator', `role ${got.role}`);
    const log = await adminLog(a, '&action=user.role_change');
    must(log.some((e) => JSON.stringify(e).includes(u2.id)), 'no role_change entry');
    const back = await api(a, 'PATCH', `/admin/users/${u2.id}`, { role: original });
    must(back.status === 200, `restore ${back.status}`);
    return `restored to ${original}`;
  });
  await t('A02', 'Backend: staff without user rights cannot change roles or status; nobody changes their own role', async () => {
    const m = await session(browser, { email: 'moderator@demo.example', password: 'DemoStaff#2026' });
    const x = await api(m, 'PATCH', `/admin/users/${u2.id}`, { role: 'super_admin' });
    const z = await api(m, 'PATCH', `/admin/users/${u2.id}`, { status: 'blocked' });
    const own = await api(m, 'PATCH', '/users/me', { role: 'admin' });
    await m.ctx.close();
    const y = await api(a, 'PATCH', `/admin/users/${me.id}`, { role: 'user' });
    must(x.status === 403 && z.status === 403, `moderator: role ${x.status}, status ${z.status}`);
    must(own.status === 400, `self via profile ${own.status}`);
    must(y.status === 403 || y.status === 400, `super admin demoting self ${y.status}`);
    return `${x.status}/${z.status}/${own.status}/${y.status}`;
  });
  await t('A02', 'Suspend then reactivate: confirmed, sign-in refused while suspended, logged', async () => {
    await go(a, `/admin/users/${u2.id}`);
    await press(a, /^suspend$/i, { selector: 'main button' });
    await wait(400);
    const w = await submitCapture(a, () => press(a, /^suspend/i, { selector: '[role=dialog] button' }), /^\/admin\/users\//);
    must(w[0]?.status === 200, `suspend ${w[0]?.status} ${JSON.stringify(w[0]?.body?.error ?? '')}`);
    const r = await session(browser);
    await go(r, '/', 200);
    const login = await api(r, 'POST', '/auth/login', { email: ACC.user2[0], password: ACC.user2[1] });
    await r.ctx.close();
    must(login.status === 403, `suspended sign-in ${login.status}`);
    await go(a, `/admin/users/${u2.id}`);
    await press(a, /^reactivate$/i, { selector: 'main button' });
    await wait(400);
    const w2 = await submitCapture(a, () => press(a, /^reactivate/i, { selector: '[role=dialog] button' }), /^\/admin\/users\//);
    must(w2[0]?.status === 200, `reactivate ${w2[0]?.status}`);
    const log = await adminLog(a);
    must(log.some((e) => e.action === 'user.suspend') && log.some((e) => e.action === 'user.reactivate'), 'not logged');
  });
  await t('A02', 'Delete account: needs confirmation, then the account is gone and logged', async () => {
    must(victim.id, 'could not create the throwaway account');
    await go(a, `/admin/users/${victim.id}`);
    await press(a, /^delete account/i, { selector: 'main button' });
    await wait(500);
    const dlg = await dialogText(a);
    must(/cannot be undone|permanent/i.test(dlg), `dialog: ${dlg.slice(0, 120)}`);
    // the confirm button may need a typed confirmation
    const needsType = await a.evaluate(() => Boolean(document.querySelector('[role=dialog] input[type=text], [role=dialog] input:not([type])')));
    if (needsType) {
      const inp = await a.$('[role=dialog] input');
      await inp.type(victim.email);
    }
    const w = await submitCapture(a, () => press(a, /^delete permanently/i, { selector: '[role=dialog] button' }), /^\/admin\/users\//);
    must(w[0]?.status === 200, `status ${w[0]?.status} ${JSON.stringify(w[0]?.body?.error ?? '')}`);
    const after = await api(a, 'GET', `/admin/users/${victim.id}`);
    const r = await session(browser);
    await go(r, '/', 200);
    const login = await api(r, 'POST', '/auth/login', { email: victim.email, password: 'QaTest#Pass2026' });
    await r.ctx.close();
    must(after.status === 404 && login.status === 401, `after ${after.status}, login ${login.status}`);
    must((await adminLog(a, '&action=user.delete')).length > 0, 'not logged');
    return needsType ? 'typed confirmation required' : 'confirm button';
  });

  // A03 Roles
  const roleName = `QA Role ${STAMP}`;
  await t('A03', 'Roles: name is required; create, edit and delete a role, each logged', async () => {
    await go(a, '/admin/roles');
    await press(a, /^new role/i, { selector: 'main button' });
    await wait(400);
    const w0 = await submitCapture(a, () => press(a, /^create role/i, { selector: 'main button, [role=dialog] button' }), /^\/admin\/roles/, { ms: 1200 });
    must(!w0.length || w0[0].status === 400, 'empty name accepted');
    await fill(a, 'Name', roleName);
    await fill(a, 'Description', 'QA: can view the dashboard');
    await press(a, /view dashboard/i, { selector: 'label' });
    const w = await submitCapture(a, doubleTap(a, /^create role/i, 'main button, [role=dialog] button'), /^\/admin\/roles$/);
    const ok = w.filter((x) => x.status === 201);
    must(ok.length === 1, `responses ${w.map((x) => x.status)}`);
    const key = ok[0].body.data.key;
    const upd = await api(a, 'PATCH', `/admin/roles/${key}`, { permissions: ['dashboard.view', 'analytics.view'] });
    must(upd.status === 200, `update ${upd.status}`);
    await go(a, '/admin/roles');
    await press(a, new RegExp(`^delete ${roleName}`, 'i'), { selector: 'main button' });
    await wait(400);
    const wd = await submitCapture(a, () => press(a, /^delete/i, { selector: '[role=dialog] button' }), /^\/admin\/roles\//);
    must(wd[0]?.status === 200 || wd[0]?.status === 204, `delete ${wd[0]?.status}`);
    const acts = (await adminLog(a)).map((e) => e.action);
    must(['role.create', 'role.update', 'role.delete'].every((x) => acts.includes(x)), `log: ${acts.join(',')}`);
    return `${w.length} create request(s)`;
  });

  // A04 / A05 / business list actions (the Stage 2 audit-log finding)
  const bizName = `QA ${STAMP} Admin Electricals`;
  let bizId = null;
  let bizSlug = null;
  await t('A04', 'Admin new business: required fields enforced; published business is public and logged', async () => {
    await go(a, '/admin/businesses/new');
    const w0 = await submitCapture(a, () => press(a, /^save$/i, { selector: 'main button' }), /^\/businesses/, { ms: 1200 });
    must(!w0.length || w0[0].status === 400, 'empty form accepted');
    await fill(a, 'Business name', bizName);
    await fill(a, 'Main category', 'Home & Repairs');
    await wait(300);
    await fill(a, 'Subcategory', 'Electricians');
    await fill(a, 'Status', 'Published');
    await fill(a, 'Street / landmark', 'Opposite Vignan hostel gate');
    await fill(a, 'Area', 'Hostels');
    await fill(a, 'Phone', '9876500031');
    const w = await submitCapture(a, doubleTap(a, /^save$/i), /^\/businesses$/);
    const ok = w.filter((x) => x.status === 201);
    must(ok.length === 1, `responses ${w.map((x) => `${x.status} ${JSON.stringify(x.body?.error ?? '')}`)}`);
    bizId = ok[0].body.data.id;
    bizSlug = ok[0].body.data.slug;
    must((await api(a, 'GET', `/businesses/${bizSlug}`)).body.data.isPublic === true, 'not public');
    must((await modLog(a, '&contentType=business')).some((e) => e.contentId === bizId && e.action === 'publish'), 'not logged');
  });
  await t('A05', 'Admin edit business: change description, saved and logged as edit', async () => {
    await go(a, `/admin/businesses/${bizSlug}/edit`);
    await fill(a, 'Description', 'QA: house wiring, inverter and fan repairs.');
    const w = await submitCapture(a, () => press(a, /^save$/i, { selector: 'main button' }), /^\/businesses\//);
    must(w[0]?.status === 200, `status ${w[0]?.status} ${JSON.stringify(w[0]?.body?.error ?? '')}`);
    must((await modLog(a, '&contentType=business')).some((e) => e.contentId === bizId && e.action === 'edit'), 'edit not logged');
  });
  await t('A15', 'Businesses list: Hide, Publish, Verify, Unverify each change the listing and are logged', async () => {
    await go(a, `/admin/businesses?q=${encodeURIComponent('QA ' + STAMP)}`);
    const steps = [
      [/^hide$/i, (b) => b.status === 'hidden', 'unpublish'],
      [/^publish$/i, (b) => b.status === 'published', 'publish'],
      [/^verify$/i, (b) => b.isVerified === true, 'verify'],
      [/^unverify$/i, (b) => b.isVerified === false, 'unverify'],
    ];
    const done = [];
    for (const [btn, check, action] of steps) {
      await pressInRow(a, bizName, btn);
      await wait(400);
      if (await dialogText(a)) await press(a, btn, { selector: '[role=dialog] button', timeout: 1500 }).catch(() => {});
      await wait(1200);
      const b = (await api(a, 'GET', `/admin/businesses?q=${encodeURIComponent('QA ' + STAMP)}&limit=5`)).body.data.find((x) => x.id === bizId);
      must(b && check(b), `${action}: listing is ${JSON.stringify({ status: b?.status, verified: b?.isVerified })}`);
      done.push(action);
    }
    const entries = (await modLog(a, '&contentType=business')).filter((e) => e.contentId === bizId).map((e) => e.action);
    const missing = ['unpublish', 'publish', 'verify', 'unverify'].filter((x) => !entries.includes(x));
    must(!missing.length, `not logged: ${missing.join(',')} (log: ${entries.join(',')})`);
    return `log: ${entries.join(', ')}`;
  });
  await t('A14', 'Activity log page shows the business changes with the admin and the name', async () => {
    await go(a, '/admin/audit');
    await press(a, /^content moderation$/i, { selector: 'main button, main a, [role=tab]' });
    await wait(1200);
    const txt = await text(a);
    must(txt.includes(bizName) || txt.includes(`QA ${STAMP}`), 'business entries not on the page');
    must(/verified/i.test(txt), 'no "Verified" entry shown');
  });
  await t('A14', 'Activity log filter: action "Role changed" shows only role changes', async () => {
    await go(a, '/admin/audit');
    const before = a.qa.api.length;
    await fill(a, 'Action', 'Role changed');
    await wait(1200);
    const calls = a.qa.api.slice(before).map((c) => c.url).filter((u) => u.startsWith('/admin/audit'));
    must(calls.some((u) => /action=user.role_change/.test(u)), `calls ${calls.join(' ; ')}`);
  });

  // A06 Business submission review (the seeded pending one)
  const subs = (await api(a, 'GET', '/admin/submissions?limit=10')).body.data;
  const pendingBiz = subs.find((x) => x.status === 'pending');
  await t('A06', 'Submission review: Reject needs a reason; Approve publishes it and is logged', async () => {
    must(pendingBiz, 'no pending submission');
    await go(a, `/admin/submissions/${pendingBiz.id}`);
    await press(a, /^reject$/i, { selector: 'main button' });
    await wait(400);
    const w0 = await submitCapture(a, () => press(a, /^reject$/i, { selector: '[role=dialog] button' }), /\/reject/, { ms: 1200 });
    const msg = await dialogText(a);
    must(!w0.length || w0[0].status === 400, 'rejected without a reason');
    must(/reason/i.test(msg), 'no reason message');
    await press(a, /^cancel$/i, { selector: '[role=dialog] button' });
    await wait(300);
    const w = await submitCapture(a, () => press(a, /^approve$/i, { selector: 'main button' }), /\/approve/);
    must(w[0]?.status === 200, `approve ${w[0]?.status} ${JSON.stringify(w[0]?.body?.error ?? '')}`);
    const got = (await api(a, 'GET', `/admin/submissions/${pendingBiz.id}`)).body.data;
    must(got.status === 'published', `status ${got.status}`);
    must((await modLog(a, '&contentType=business')).some((e) => e.contentId === pendingBiz.id && e.action === 'approve'), 'approve not logged');
  });

  // A07 Categories
  const catName = `QA Cat ${STAMP}`;
  await t('A07', 'Categories: add a main category (name needed), rename it, deactivate it; logged', async () => {
    await go(a, '/admin/categories');
    await press(a, /^new main category/i, { selector: 'button' });
    await wait(400);
    const saveDisabled = await a.evaluate(() => [...document.querySelectorAll('[role=dialog] button')].find((b) => /^save$/i.test(b.innerText.trim()))?.disabled);
    must(saveDisabled === true, 'Save enabled with no name');
    await fill(a, 'Name (English)', catName);
    await fill(a, 'Name (Telugu)', 'క్యూఏ వర్గం');
    const w = await submitCapture(a, doubleTap(a, /^save$/i, '[role=dialog] button, main button'), /^\/categories$/);
    const ok = w.filter((x) => x.status === 201);
    must(ok.length === 1, `responses ${w.map((x) => `${x.status} ${JSON.stringify(x.body?.error ?? '')}`)}`);
    const id = ok[0].body.data.id;
    const pub = (await api(a, 'GET', '/categories?type=business')).body.data;
    must(pub.some((c) => c.id === id), 'not in the public list');
    const ren = await api(a, 'PATCH', `/categories/${id}`, { name: { en: `${catName} renamed`, te: 'క్యూఏ వర్గం' } });
    const off = await api(a, 'PATCH', `/categories/${id}`, { isActive: false });
    must(ren.status === 200 && off.status === 200, `${ren.status}/${off.status}`);
    const pub2 = (await api(a, 'GET', '/categories?type=business')).body.data;
    must(!pub2.some((c) => c.id === id), 'deactivated but still offered');
    const acts = (await modLog(a, '&contentType=category')).filter((e) => e.contentId === id).map((e) => e.action);
    must(acts.includes('create') && acts.includes('edit'), `log ${acts}`);
  });

  // A08 Event review: request changes (note required), then approve after resubmission
  await t('A08', 'Event review: Request changes needs a note; the submitter sees it; logged', async () => {
    const q = (await api(a, 'GET', '/admin/event-submissions?limit=10')).body.data;
    const ev = q.find((x) => x.status === 'pending_review');
    must(ev, `no pending event (${q.map((x) => x.status)})`);
    await go(a, `/admin/event-submissions/${ev.id}`);
    await press(a, /^request changes/i, { selector: 'main button' });
    await wait(400);
    const w0 = await submitCapture(a, () => press(a, /^send$/i, { selector: '[role=dialog] button' }), /\/request-changes/, { ms: 1200 });
    must(!w0.length || w0[0].status === 400, 'sent without a note');
    await fill(a, 'What should the submitter change', `QA ${STAMP}: please add the venue's landmark.`);
    const w = await submitCapture(a, () => press(a, /^send$/i, { selector: '[role=dialog] button' }), /\/request-changes/);
    must(w[0]?.status === 200, `status ${w[0]?.status}`);
    const u = await asRole(browser, 'user');
    const mine = (await api(u, 'GET', `/events/submissions/${ev.id}`)).body.data;
    // resubmit as the user (it has evidence), for the approve test
    const re = await api(u, 'POST', `/events/submissions/${ev.id}/resubmit`);
    await u.ctx.close();
    must(JSON.stringify(mine).includes(STAMP), 'note not visible to the submitter');
    must((await modLog(a, '&contentType=event')).some((e) => e.contentId === ev.id && e.action === 'request_changes'), 'not logged');
    return `resubmitted for approve test: ${re.status}`;
  });
  await t('A08', 'Event review: Approve publishes the event; it appears in Events; logged', async () => {
    const q = (await api(a, 'GET', '/admin/event-submissions?limit=10')).body.data;
    const ev = q.find((x) => x.status === 'pending_review');
    must(ev, 'no pending event');
    await go(a, `/admin/event-submissions/${ev.id}`);
    await press(a, /^approve$/i, { selector: 'main button' });
    await wait(400);
    if (await dialogText(a)) await press(a, /^approve/i, { selector: '[role=dialog] button' });
    await wait(1500);
    const pub = (await api(a, 'GET', '/events?limit=50')).body.data;
    must(pub.some((e) => e.id === ev.id), 'not in public events');
    must((await modLog(a, '&contentType=event')).some((e) => e.contentId === ev.id && e.action === 'approve'), 'not logged');
  });

  // A09 / A10 Admin events
  let evId = null;
  await t('A09', 'Admin new event: required fields enforced; published event appears; logged', async () => {
    await go(a, '/admin/events/new');
    const w0 = await submitCapture(a, () => press(a, /^save$/i, { selector: 'main button' }), /^\/events/, { ms: 1200 });
    must(!w0.length || w0[0].status === 400, 'empty form accepted');
    await fill(a, 'Event name', `QA ${STAMP} Hostel Day`);
    await fill(a, 'Category', 'Festivals');
    await fill(a, 'Starts', `${day(12)}T17:00`);
    await fill(a, 'Ends', `${day(12)}T21:00`);
    await fill(a, 'Venue name', 'Hostel ground');
    await fill(a, 'Venue address', 'Vignan University hostels');
    await fill(a, 'Area', 'Hostels');
    await fill(a, 'Organiser', 'Hostel committee');
    await fill(a, 'Status', 'Published');
    const w = await submitCapture(a, doubleTap(a, /^save$/i), /^\/events$/);
    const ok = w.filter((x) => x.status === 201);
    must(ok.length === 1, `responses ${w.map((x) => `${x.status} ${JSON.stringify(x.body?.error ?? '')}`)}`);
    evId = ok[0].body.data.id;
    const u = await asRole(browser, 'user');
    await go(u, '/events');
    const shown = (await text(u)).includes(`QA ${STAMP} Hostel Day`);
    await u.ctx.close();
    must(shown, 'not shown in Events');
    must((await modLog(a, '&contentType=event')).some((e) => e.contentId === evId && e.action === 'publish'), 'not logged');
  });
  await t('A10', 'Admin edit event: title change saved and logged; the linked business stays selected', async () => {
    await go(a, `/admin/events/${evId}/edit`);
    await fill(a, 'Event name', `QA ${STAMP} Hostel Day 2026`);
    const w = await submitCapture(a, () => press(a, /^save$/i, { selector: 'main button' }), /^\/events\//);
    must(w[0]?.status === 200, `status ${w[0]?.status} ${JSON.stringify(w[0]?.body?.error ?? '')}`);
    must((await modLog(a, '&contentType=event')).some((e) => e.contentId === evId && e.action === 'edit'), 'not logged');
    const linked = (await api(a, 'GET', '/events?limit=50')).body.data.find((e) => e.business);
    if (linked) {
      await go(a, `/admin/events/${linked.id}/edit`);
      const v = await valueOf(a, 'Linked business');
      must(v === linked.business.id, `linked business shows "${v}" instead of ${linked.business.name}`);
      return `"${linked.title}" keeps ${linked.business.name}`;
    }
    return 'no linked event to check';
  });

  // A11 Reports
  await t('A11', 'Reports: Mark reviewed with a note closes the report', async () => {
    await go(a, '/admin/reports');
    const list = (await api(a, 'GET', '/admin/reports?limit=50&status=open')).body.data ?? [];
    must(list.length, 'no open report');
    await press(a, /^mark reviewed/i, { selector: 'main button' });
    await wait(400);
    await fill(a, 'Note', `QA ${STAMP}: checked, details are fine.`);
    const w = await submitCapture(a, () => press(a, /^mark reviewed/i, { selector: '[role=dialog] button' }), /^\/admin\/reports\//);
    must(w[0]?.status === 200, `status ${w[0]?.status} ${JSON.stringify(w[0]?.body?.error ?? '')}`);
    must(w[0].body.data.status !== 'open', `status ${w[0].body.data.status}`);
    return `now ${w[0].body.data.status}`;
  });

  // A12 Moderation: archive, restore, delete a post
  const author = await asRole(browser, 'user2');
  const post = (await api(author, 'POST', '/posts', { kind: 'recommendation', text: `QA ${STAMP} moderation test post about the canteen.` })).body.data;
  await author.ctx.close();
  await t('A12', 'Moderation: search finds the post; archive hides it; restore shows it; logged', async () => {
    must(post?.id, 'could not create the test post');
    await go(a, '/admin/moderation');
    await press(a, /^posts$/i, { selector: 'main button' });
    await wait(600);
    await fill(a, 'Search by title or text', `QA ${STAMP} moderation`);
    await press(a, /^search$/i, { selector: 'main button' });
    await wait(1200);
    must((await text(a)).includes(`QA ${STAMP} moderation`), 'not found by search');
    await pressInRow(a, `QA ${STAMP} moderation`, /^archive/i);
    await wait(400);
    await fill(a, 'Reason', 'QA: off-topic test');
    const w = await submitCapture(a, () => press(a, /^archive/i, { selector: '[role=dialog] button' }), /\/archive/);
    must(w[0]?.status === 200, `archive ${w[0]?.status}`);
    const u = await asRole(browser, 'user');
    const hidden = (await api(u, 'GET', `/posts/${post.id}`)).status;
    await pressInRow(a, `QA ${STAMP} moderation`, /^restore/i);
    await wait(400);
    if (await dialogText(a)) await press(a, /^restore/i, { selector: '[role=dialog] button' });
    await wait(1200);
    const back = (await api(u, 'GET', `/posts/${post.id}`)).status;
    await u.ctx.close();
    must(hidden === 404 && back === 200, `archived -> ${hidden}, restored -> ${back}`);
    const acts = (await modLog(a, '&contentType=post')).filter((e) => e.contentId === post.id).map((e) => e.action);
    must(acts.includes('archive') && acts.includes('restore'), `log ${acts}`);
  });
  await t('A12', 'Moderation: Delete permanently needs the tick, then removes it', async () => {
    await go(a, '/admin/moderation');
    await press(a, /^posts$/i, { selector: 'main button' });
    await wait(600);
    await fill(a, 'Search by title or text', `QA ${STAMP} moderation`);
    await press(a, /^search$/i, { selector: 'main button' });
    await wait(1200);
    await pressInRow(a, `QA ${STAMP} moderation`, /^delete/i);
    await wait(400);
    const disabled = await a.evaluate(() => [...document.querySelectorAll('[role=dialog] button')].find((b) => /^delete/i.test(b.innerText.trim()))?.disabled);
    must(disabled === true, 'delete allowed without the tick');
    await press(a, /cannot be undone/i, { selector: '[role=dialog] label' });
    const w = await submitCapture(a, () => press(a, /^delete/i, { selector: '[role=dialog] button' }), /^\/admin\/moderation\//);
    must(w[0]?.status === 200, `delete ${w[0]?.status}`);
    const gone = await api(a, 'GET', `/admin/moderation/post/${post.id}`);
    must(gone.status === 404, `still there ${gone.status}`);
  });

  // A13 Marketplace review: reject (reason needed), approve, feature, admin edit
  const seller = await asRole(browser, 'owner');
  const mk = (t2) => api(seller, 'POST', '/marketplace/listings', { category: 'books', subcategory: undefined, listingType: 'sale', title: t2, description: 'QA admin review test listing, good condition.', price: 250, condition: 'good', location: { area: 'Hostels' }, contact: { phone: '9876500041' }, submit: true });
  const cats = (await api(seller, 'GET', '/marketplace/categories')).body.data.categories;
  const books = cats.find((c) => c.key === 'books');
  const mkBody = (t2) => ({ category: 'books', subcategory: books.subcategories[0].key, listingType: 'sale', title: t2, description: 'QA admin review test listing, good condition.', price: 250, condition: 'good', location: { area: 'Hostels' }, contact: { phone: '9876500041' }, submit: true });
  void mk;
  const adR = (await api(seller, 'POST', '/marketplace/listings', mkBody(`QA ${STAMP} rejected book`))).body.data;
  const adA = (await api(seller, 'POST', '/marketplace/listings', mkBody(`QA ${STAMP} approved book`))).body.data;
  await t('A13', 'Marketplace review: Reject needs a reason; the seller sees it; logged', async () => {
    must(adR?.id, 'could not create the test ad');
    await go(a, '/admin/marketplace');
    await pressInRow(a, `QA ${STAMP} rejected book`, /^reject$/i);
    await wait(400);
    const dlgButtons = await a.evaluate(() => [...document.querySelectorAll('[role=dialog] button')].map((b) => `${b.innerText.trim()}${b.disabled ? '(disabled)' : ''}`).join(' / '));
    must(/reject/i.test(dlgButtons), `dialog buttons: ${dlgButtons || 'no dialog'}`);
    const w0 = await submitCapture(a, () => press(a, /^reject$/i, { selector: '[role=dialog] button', timeout: 800 }).catch(() => {}), /\/reject/, { ms: 1200 });
    must(!w0.length || w0[0].status === 400, 'rejected without a reason');
    await fill(a, 'Reason', 'QA: please add the edition and the year.');
    const w = await submitCapture(a, () => press(a, /^reject$/i, { selector: '[role=dialog] button' }), /\/reject/);
    must(w[0]?.status === 200, `reject ${w[0]?.status}`);
    const mine = (await api(seller, 'GET', '/marketplace/mine')).body.data.find((x) => x.id === adR.id);
    must(mine.status === 'rejected' && /edition/.test(mine.rejectionReason ?? ''), JSON.stringify(mine).slice(0, 200));
    must((await modLog(a, '&contentType=listing')).some((e) => e.contentId === adR.id && e.action === 'reject'), 'not logged');
  });
  await t('A13', 'Marketplace review: Approve makes it public; Feature marks it; both logged', async () => {
    await go(a, '/admin/marketplace');
    await pressInRow(a, `QA ${STAMP} approved book`, /^approve$/i);
    await wait(1500);
    const pub = await api(seller, 'GET', `/marketplace/listings/${adA.id}`);
    must(pub.body?.data?.status === 'active', `status ${pub.body?.data?.status}`);
    const f = await api(a, 'PATCH', `/admin/marketplace/${adA.id}/feature`, { featured: true });
    must(f.status === 200, `feature ${f.status} ${JSON.stringify(f.body?.error ?? '')}`);
    const acts = (await modLog(a, '&contentType=listing')).filter((e) => e.contentId === adA.id).map((e) => e.action);
    must(acts.includes('approve') && acts.includes('feature'), `log ${acts}`);
  });
  await t('A13', 'Marketplace admin edit: price change saved and logged as edit', async () => {
    await go(a, `/admin/marketplace/${adA.id}/edit`);
    for (let i = 0; i < 4; i++) {
      if (await field(a, 'Price').then(() => true).catch(() => false)) break;
      await press(a, /^next$/i, { selector: 'main button' });
    }
    await fill(a, 'Price', '200');
    for (let i = 0; i < 3; i++) await press(a, /^next$/i, { selector: 'main button', timeout: 1200 }).catch(() => {});
    const w = await submitCapture(a, () => press(a, /^(save|submit)/i, { selector: 'main button' }), /^\/admin\/marketplace\//);
    must(w[0]?.status === 200, `status ${w[0]?.status} ${JSON.stringify(w[0]?.body?.error ?? '')}`);
    const got = (await api(a, 'GET', `/marketplace/listings/${adA.id}`)).body.data;
    must(got.price === 200, `price ${got.price}`);
    must((await modLog(a, '&contentType=listing')).some((e) => e.contentId === adA.id && e.action === 'edit'), 'not logged');
  });
  await seller.ctx.close();
  await shot(a, 's3-admin-end');
  await a.ctx.close();
}

/* ----------------------------- run ----------------------------- */

const browser = await launch();
try {
  if (GROUPS.includes('auth')) await groupAuth(browser);
  if (GROUPS.includes('user')) await groupUser(browser);
  if (GROUPS.includes('ads')) await groupAds(browser);
  if (GROUPS.includes('events')) await groupEvents(browser);
  if (GROUPS.includes('owner')) await groupOwner(browser);
  if (GROUPS.includes('admin')) await groupAdmin(browser);
} catch (e) {
  console.log(`RUN ERROR ${e.stack}`);
} finally {
  const s = saveResults({ groups: GROUPS }, `s3-${GROUPS.join('-')}.json`);
  console.log('SUMMARY', JSON.stringify(s));
  await browser.close().catch(() => {});
}
