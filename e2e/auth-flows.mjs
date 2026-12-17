/**
 * Account flows end to end against the local demo (real API, real database, real emails written
 * to e2e/results/outbox by the demo instead of being sent). Nothing is mocked.
 *   DEMO_API_PORT=4056 DEMO_WEB_PORT=5175 npm run demo   then
 *   QA_BASE=http://localhost:5175 node e2e/auth-flows.mjs
 * Results: e2e/results/auth-flows.json, screenshots e2e/results/shots/auth-*.png
 */
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { BASE, launch, session, api, go, wait, check, record, saveResults, shot, fillLabel, clickText, bodyText } from './lib.mjs';

const OUTBOX = fileURLToPath(new URL('./results/outbox/', import.meta.url));
const STAMP = Date.now().toString(36);
const EMAIL = `qa-${STAMP}@example.com`;
const TE_EMAIL = `qa-te-${STAMP}@example.com`;
const PASSWORD = 'Tenali-Guava-31';
const NEW_PASSWORD = 'Vignan-Mango-47';

function mails(to) {
  if (!existsSync(OUTBOX)) return [];
  return readdirSync(OUTBOX)
    .sort()
    .map((f) => JSON.parse(readFileSync(OUTBOX + f, 'utf8')))
    .filter((m) => !to || m.to === to);
}
const linkIn = (m) => /(https?:\/\/[^\s]+#token=[A-Za-z0-9_-]{43})/.exec(m?.text ?? '')?.[1];
const toBase = (url) => url.replace(/^https?:\/\/[^/]+/, BASE); // same app, whatever host the link names
async function until(fn, ms = 8000) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) return v;
    await wait(250);
  }
}
const pathOf = (page) => new URL(page.url()).pathname;
const text = (page) => bodyText(page);
const pressSubmit = (page) => page.click('form button[type="submit"]');
const buttonState = (page, re) =>
  page.evaluate((src) => {
    const rx = new RegExp(src, 'i');
    const b = [...document.querySelectorAll('button')].find((x) => rx.test(x.innerText.trim()));
    return b ? { text: b.innerText.trim(), disabled: b.disabled } : null;
  }, re.source);

const browser = await launch();
const A = 'auth';
try {
  // ---- Login screen structure -----------------------------------------------------------
  const anon = await session(browser);
  await go(anon, '/login');
  await check(A, 'Login: email, password, "Forgot password?" under the password, Log in, sign-up link', async () => {
    const order = await anon.evaluate(() => {
      const els = [...document.querySelectorAll('form input, form a, form button[type=submit]')];
      return els.map((e) => (e.tagName === 'INPUT' ? e.type : e.innerText.trim()));
    });
    const t = await text(anon);
    if (order.join('|') !== 'email|password|Forgot password?|Log in') return `form order: ${order.join(' | ')}`;
    if (!/New to ManaVignan\?\s*Create account/.test(t)) return 'no sign-up link';
    return true;
  });
  record(A, 'Continue with Google button (needs a Google OAuth client id)', 'BLOCKED', 'GOOGLE_CLIENT_ID not configured; the button is hidden until it is');
  await shot(anon, 'auth-01-login');

  // ---- Sign-up validation ---------------------------------------------------------------
  await go(anon, '/login?mode=register');
  await check(A, 'Sign-up: weak password and mismatched confirmation are caught before any request', async () => {
    const before = anon.qa.api.length;
    await fillLabel(anon, 'Full name', 'QA Person');
    await fillLabel(anon, 'Email', EMAIL);
    await fillLabel(anon, 'Password', 'abcdefgh');
    await fillLabel(anon, 'Confirm password', 'abcdefgx');
    await pressSubmit(anon);
    await wait(500);
    const t = await text(anon);
    const sent = anon.qa.api.slice(before).filter((c) => c.url.startsWith('/auth/register'));
    if (!t.includes('Use at least 8 characters, with a letter and a number.')) return 'no password rule message';
    if (!t.includes("The passwords don't match.")) return 'no mismatch message';
    if (sent.length) return 'request was sent';
    return true;
  });
  await shot(anon, 'auth-02-signup-errors');

  // ---- Sign-up -> verification pending --------------------------------------------------
  await check(A, 'Sign-up creates the account, one request, and opens "Please verify your email address." with the address', async () => {
    const before = anon.qa.api.length;
    await fillLabel(anon, 'Password', PASSWORD);
    await fillLabel(anon, 'Confirm password', PASSWORD);
    // The Terms of Use and Privacy Policy box must be ticked (the server refuses the sign-up otherwise).
    await anon.click('form input[type=checkbox]');
    await pressSubmit(anon);
    await until(async () => pathOf(anon) === '/verify-email');
    await wait(600);
    const t = await text(anon);
    const sent = anon.qa.api.slice(before).filter((c) => c.method === 'POST' && c.url.startsWith('/auth/register'));
    if (sent.length !== 1) return `${sent.length} register requests`;
    if (pathOf(anon) !== '/verify-email') return `at ${pathOf(anon)}`;
    if (!t.includes('Please verify your email address.') || !t.includes(EMAIL)) return 'pending screen text missing';
    if (!/spam/i.test(t)) return 'no spam-folder hint';
    const resend = await buttonState(anon, /^Resend in \d+ s$/);
    if (!resend?.disabled) return `resend should count down: ${JSON.stringify(resend)}`;
    return true;
  });
  await shot(anon, 'auth-03-verify-pending');

  let firstLink;
  await check(A, 'Verification email: one message, branded, link to /verify-email#token=…, 24-hour expiry, plain-text part', async () => {
    const m = await until(() => mails(EMAIL));
    if (m.length !== 1) return `${m.length} emails`;
    firstLink = linkIn(m[0]);
    if (!firstLink?.includes('/verify-email#token=')) return 'no verification link';
    if (!/ManaVignan/.test(m[0].html) || !/Confirm my email/.test(m[0].html)) return 'html not branded';
    if (!/24 hours/.test(m[0].text)) return 'no expiry in text';
    return true;
  });

  await check(A, 'Unconfirmed: the app stays closed (redirect to verify) and the API refuses with EMAIL_NOT_VERIFIED', async () => {
    await go(anon, '/marketplace');
    const p = pathOf(anon);
    const r = await api(anon, 'PATCH', '/users/me', { language: 'en' });
    if (p !== '/verify-email') return `opened ${p}`;
    if (r.status !== 403 || r.body?.error?.code !== 'EMAIL_NOT_VERIFIED') return `API ${r.status} ${r.body?.error?.code}`;
    return true;
  });

  await check(A, '"I\'ve confirmed it" before confirming says it is not confirmed yet', async () => {
    await clickText(anon, 'button', "I've confirmed it", { exact: true });
    await wait(800);
    return (await text(anon)).includes('Not confirmed yet') || 'no "not confirmed yet" note';
  });

  await check(A, 'Resend is refused by the server inside the 60 s cooldown (API)', async () => {
    const r = await api(anon, 'POST', '/auth/resend-verification');
    const wait_ = Number(r.body?.error?.details?.[0]?.message);
    if (r.status !== 429 || !(wait_ > 0 && wait_ <= 60)) return `${r.status} retryAfter=${wait_}`;
    return mails(EMAIL).length === 1 || 'an email was sent anyway';
  });

  // Wait out the cooldown, then resend from the button.
  await until(async () => !(await buttonState(anon, /^Resend in \d+ s$/)), 70_000);
  await check(A, 'Resend after the countdown: one new email, confirmation note, countdown restarts', async () => {
    const before = anon.qa.api.length;
    await clickText(anon, 'button', 'Resend verification email', { exact: true });
    await wait(1200);
    const sent = anon.qa.api.slice(before).filter((c) => c.url.startsWith('/auth/resend-verification'));
    const m = await until(() => mails(EMAIL).length === 2 && mails(EMAIL));
    if (sent.length !== 1) return `${sent.length} resend requests`;
    if (!m) return `emails: ${mails(EMAIL).length}`;
    if (!(await text(anon)).includes('A new email is on its way')) return 'no confirmation note';
    if (!(await buttonState(anon, /^Resend in \d+ s$/))?.disabled) return 'countdown did not restart';
    return true;
  });
  await shot(anon, 'auth-04-resent');
  const secondLink = linkIn(mails(EMAIL)[1]);

  const other = await session(browser); // a different device: no session
  await check(A, 'The superseded (first) link no longer works', async () => {
    await other.goto(toBase(firstLink), { waitUntil: 'networkidle0' });
    await wait(800);
    const t = await text(other);
    return (t.includes("This link doesn't work any more") && t.includes('Log in to get a new one')) || `shown: ${t.slice(0, 160)}`;
  });
  await shot(other, 'auth-05-old-link');

  await check(A, 'The new link confirms the email, removes the token from the address bar, and opens the app', async () => {
    await anon.goto(toBase(secondLink), { waitUntil: 'networkidle0' });
    await until(async () => (await text(anon)).includes('Email confirmed'));
    if (anon.url().includes('token=')) return 'token still in the address bar';
    await shot(anon, 'auth-06-confirmed');
    await clickText(anon, 'button', 'Continue', { exact: true });
    await until(async () => pathOf(anon) === '/');
    const r = await api(anon, 'PATCH', '/users/me', { language: 'en' });
    if (pathOf(anon) !== '/') return `at ${pathOf(anon)}`;
    return r.status === 200 || `API now ${r.status}`;
  });

  await check(A, 'Opening the used link again (another device) is refused', async () => {
    await other.goto(toBase(secondLink), { waitUntil: 'networkidle0' });
    await wait(800);
    return (await text(other)).includes("This link doesn't work any more") || 'used link accepted';
  });

  // ---- Forgot password ------------------------------------------------------------------
  const fp = await session(browser);
  await go(fp, '/login');
  await check(A, '"Forgot password?" carries the typed email to the request form', async () => {
    await fillLabel(fp, 'Email', EMAIL);
    await clickText(fp, 'a', 'Forgot password?', { exact: true });
    await until(async () => pathOf(fp) === '/forgot-password');
    await wait(500);
    const v = await fp.$eval('input[type=email]', (e) => e.value);
    return v === EMAIL || `prefilled "${v}"`;
  });
  await shot(fp, 'auth-07-forgot');

  await check(A, 'Forgot: an invalid email is caught in the form', async () => {
    const before = fp.qa.api.length;
    await fillLabel(fp, 'Email', 'not-an-email');
    await pressSubmit(fp);
    await wait(400);
    const sent = fp.qa.api.slice(before).filter((c) => c.url.startsWith('/auth/forgot-password'));
    return ((await text(fp)).includes('Enter a valid email address.') && !sent.length) || 'not caught';
  });

  const neutral = "We've sent password reset instructions if an account exists with this email address.";
  await check(A, 'Forgot (unknown address): the same neutral confirmation, and no email is sent', async () => {
    const before = mails().length;
    await fillLabel(fp, 'Email', `nobody-${STAMP}@example.com`);
    await pressSubmit(fp);
    await until(async () => (await text(fp)).includes(neutral));
    await wait(1000);
    if (!(await text(fp)).includes(neutral)) return 'no confirmation';
    return mails().length === before || 'an email was sent';
  });

  await check(A, 'Forgot (real account, double tap): one request, same confirmation, one reset email with a 30-minute link', async () => {
    await clickText(fp, 'button', 'Send another link', { exact: true });
    await wait(300);
    await fillLabel(fp, 'Email', EMAIL);
    const before = fp.qa.api.length;
    const btn = await fp.$('form button[type="submit"]');
    await Promise.all([btn.click(), wait(30).then(() => btn.click().catch(() => {}))]);
    await until(async () => (await text(fp)).includes(neutral));
    const sent = fp.qa.api.slice(before).filter((c) => c.url.startsWith('/auth/forgot-password'));
    const m = await until(() => mails(EMAIL).find((x) => x.kind === 'password_reset'));
    if (sent.length !== 1) return `${sent.length} requests`;
    if (!m) return 'no reset email';
    if (!/30 minutes/.test(m.text) || !linkIn(m)?.includes('/reset-password#token=')) return 'bad reset email';
    return true;
  });
  await shot(fp, 'auth-08-forgot-sent');
  const resetLink = linkIn(mails(EMAIL).find((x) => x.kind === 'password_reset'));

  await check(A, 'Reset link with a malformed token says it does not work, without asking the server', async () => {
    const before = other.qa.api.length;
    await other.goto(`${BASE}/reset-password#token=abc`, { waitUntil: 'networkidle0' });
    await wait(600);
    const asked = other.qa.api.slice(before).filter((c) => c.url.startsWith('/auth/reset-password'));
    return ((await text(other)).includes("This link doesn't work any more") && !asked.length) || 'not refused locally';
  });

  // The signed-in browser (anon) must be signed out by the reset.
  await check(A, 'Reset: weak and mismatched passwords are caught; a valid one changes it and opens login with a note', async () => {
    await other.goto(toBase(resetLink), { waitUntil: 'networkidle0' });
    await until(async () => (await text(other)).includes('Choose a new password'));
    if (other.url().includes('token=')) return 'token still in the address bar';
    await shot(other, 'auth-09-reset-form');
    await fillLabel(other, 'New password', 'password');
    await fillLabel(other, 'Confirm password', 'passwort');
    await pressSubmit(other);
    await wait(400);
    let t = await text(other);
    if (!t.includes('Use at least 8 characters') || !t.includes("The passwords don't match.")) return 'client rules not shown';
    await fillLabel(other, 'New password', 'Password123');
    await fillLabel(other, 'Confirm password', 'Password123');
    await pressSubmit(other);
    await wait(900);
    t = await text(other);
    if (!t.includes('This password is too common')) return 'server rule (common password) not shown';
    await fillLabel(other, 'New password', NEW_PASSWORD);
    await fillLabel(other, 'Confirm password', NEW_PASSWORD);
    await pressSubmit(other);
    await until(async () => pathOf(other) === '/login');
    await wait(500);
    t = await text(other);
    await shot(other, 'auth-10-reset-done');
    return (pathOf(other) === '/login' && t.includes('Password changed. Log in with your new password.')) || `at ${pathOf(other)}`;
  });

  await check(A, 'After the reset, the other signed-in browser is signed out (sessions ended everywhere)', async () => {
    const r = await api(anon, 'GET', '/auth/me');
    return r.status === 401 || `GET /auth/me ${r.status}`;
  });

  await check(A, '"Password changed" email sent, without any link token', async () => {
    const m = await until(() => mails(EMAIL).find((x) => x.kind === 'password_changed'));
    return (m && !/token=/.test(m.text) && /signed out on every device/.test(m.text)) || 'missing or wrong';
  });

  await check(A, 'The used reset link is refused', async () => {
    await other.goto(toBase(resetLink), { waitUntil: 'networkidle0' });
    await wait(900);
    return (await text(other)).includes("This link doesn't work any more") || 'used link accepted';
  });

  await check(A, 'Old password refused, new password works (through the login form)', async () => {
    const s = await session(browser);
    await go(s, '/login');
    await fillLabel(s, 'Email', EMAIL);
    await fillLabel(s, 'Password', PASSWORD);
    await pressSubmit(s);
    await wait(1000);
    const oldRefused = (await text(s)).includes('Email or password is incorrect.');
    await fillLabel(s, 'Password', NEW_PASSWORD);
    await pressSubmit(s);
    await until(async () => pathOf(s) === '/');
    const me = await api(s, 'GET', '/auth/me');
    await s.ctx.close();
    if (!oldRefused) return 'old password not refused';
    return (me.status === 200 && me.body.data.emailVerified === true) || `me ${me.status}`;
  });

  // ---- Telugu ----------------------------------------------------------------------------
  await check(A, 'Telugu sign-up: Telugu screen and a Telugu verification email', async () => {
    const s = await session(browser);
    await go(s, '/login?mode=register');
    await s.evaluate(() => localStorage.setItem('mt.lang', JSON.stringify('te')));
    await go(s, '/login?mode=register');
    const inputs = await s.$$('form input');
    await inputs[0].type('తెలుగు వ్యక్తి');
    await inputs[1].type(TE_EMAIL);
    await inputs[2].type(PASSWORD);
    await inputs[3].type(PASSWORD);
    await pressSubmit(s);
    await until(async () => pathOf(s) === '/verify-email');
    await wait(600);
    const t = await text(s);
    await shot(s, 'auth-11-verify-te');
    const m = await until(() => mails(TE_EMAIL)[0]);
    await s.evaluate(() => localStorage.setItem('mt.lang', JSON.stringify('en')));
    await s.ctx.close();
    if (!t.includes('దయచేసి మీ ఈమెయిల్ చిరునామాను ధృవీకరించండి.')) return 'screen not in Telugu';
    return /నిర్ధారించండి/.test(m?.subject ?? '') || `subject ${m?.subject}`;
  });

  // ---- Existing accounts ------------------------------------------------------------------
  await check(A, 'Existing (demo) accounts are unaffected: sign in and use the app straight away', async () => {
    const s = await session(browser, { email: 'user@demo.example', password: 'DemoUser#2026' });
    const me = await api(s, 'GET', '/auth/me');
    await go(s, '/marketplace');
    const p = pathOf(s);
    await s.ctx.close();
    return (me.body.data.emailVerified === true && p === '/marketplace') || `verified=${me.body.data.emailVerified} at ${p}`;
  });

  const errors = [anon, other, fp].flatMap((p) => p.qa.errors);
  await check(A, 'No page errors in the browser', async () => errors.length === 0 || errors.slice(0, 3).join(' | '));
} finally {
  const summary = saveResults({ email: EMAIL }, 'auth-flows.json');
  console.log('SUMMARY', JSON.stringify(summary));
  await browser.close();
}
