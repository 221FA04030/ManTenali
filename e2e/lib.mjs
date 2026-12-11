// Small helpers for the browser QA suite (puppeteer-core + the installed Chrome).
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

export const BASE = process.env.QA_BASE ?? 'http://localhost:5174';
export const OUT = new URL('./results/', import.meta.url);
mkdirSync(new URL('./shots/', OUT), { recursive: true });

const CHROME = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  '/usr/bin/google-chrome',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].find((p) => p && existsSync(p));

export const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** Results: PASS / FAIL / BLOCKED / NOT IMPLEMENTED, grouped by area. */
export const results = [];
export function record(area, name, status, detail = '') {
  results.push({ area, name, status, detail: typeof detail === 'string' ? detail : JSON.stringify(detail) });
  const mark = { PASS: 'ok  ', FAIL: 'FAIL', BLOCKED: 'BLKD', 'NOT IMPLEMENTED': 'N/I ' }[status] ?? status;
  console.log(`${mark} [${area}] ${name}${status === 'PASS' ? '' : ` - ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`}`);
}
/** Run one check: a thrown error or a false/'string' result is a FAIL (the string is the reason). */
export async function check(area, name, fn) {
  try {
    const r = await fn();
    if (r === true || r === undefined) record(area, name, 'PASS');
    else record(area, name, 'FAIL', r === false ? 'condition not met' : r);
  } catch (e) {
    record(area, name, 'FAIL', String(e?.message ?? e).split('\n')[0]);
  }
}
export function saveResults(extra = {}, file = 'qa-results.json') {
  const summary = results.reduce((a, r) => ({ ...a, [r.status]: (a[r.status] ?? 0) + 1 }), {});
  writeFileSync(new URL(file, OUT), JSON.stringify({ when: new Date().toISOString(), base: BASE, summary, results, ...extra }, null, 2));
  return summary;
}

export async function launch() {
  if (!CHROME) throw new Error('Chrome not found; set CHROME_PATH');
  // CHROME_ARGS: extra flags, e.g. "--disable-gpu" when headless Chrome keeps crashing on a machine.
  const args = (process.env.CHROME_ARGS ?? '').split(' ').filter(Boolean);
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 60000, args });
  // If Chrome goes away mid-run, say so (and when) instead of leaving only "detached Frame" errors.
  browser.on('disconnected', () => console.log(`BROWSER DISCONNECTED at ${new Date().toISOString()} (pid ${browser.process()?.pid ?? '?'}, exit ${browser.process()?.exitCode ?? '?'} ${browser.process()?.signalCode ?? ''})`));
  return browser;
}

/** A fresh browser context (own cookies and storage), optionally signed in. */
export async function session(browser, { email, password, viewport = { width: 390, height: 844 } } = {}) {
  const ctx = await browser.createBrowserContext();
  const page = await preparePage(await ctx.newPage(), viewport);
  page.ctx = ctx;
  if (email) await login(page, email, password);
  return page;
}

/**
 * Another tab in the same browser profile as `signedIn` (same cookies, so same
 * account, without another login: sign-ins are rate limited per network).
 * Its `ctx.close()` closes just this tab.
 */
export async function tabOf(signedIn, { viewport = { width: 390, height: 844 } } = {}) {
  const page = await preparePage(await signedIn.ctx.newPage(), viewport);
  page.ctx = { close: () => page.close(), overridePermissions: (...args) => signedIn.ctx.overridePermissions(...args) };
  return page;
}

async function preparePage(page, viewport) {
  await page.setViewport({ ...viewport, deviceScaleFactor: 1 });
  page.qa = { errors: [], api: [], dialogs: [] };
  page.on('pageerror', (e) => page.qa.errors.push(e.message));
  // A renderer crash ("Aw, Snap") shows up later only as a detached frame, so log it when it happens.
  page.on('error', (e) => console.log(`TAB CRASHED: ${e.message} (last url ${page.url()})`));
  page.on('close', () => console.log(`page closed at ${new Date().toISOString()} (last url ${page.url()})`));
  page.on('dialog', async (d) => {
    page.qa.dialogs.push(d.message());
    await d.dismiss().catch(() => {});
  });
  page.on('request', (r) => {
    const u = r.url();
    if (u.includes('/api/v1/')) page.qa.api.push({ method: r.method(), url: u.slice(u.indexOf('/api/v1') + 7) });
  });
  return page;
}

export async function login(page, email, password) {
  await page.goto(`${BASE}/login`, { waitUntil: 'networkidle0' });
  await page.type('input[type="email"]', email);
  await page.type('input[type="password"]', password);
  await Promise.all([page.waitForNavigation({ waitUntil: 'networkidle0' }).catch(() => {}), page.click('form button[type="submit"]')]);
  // Fail loudly: a refused sign-in (wrong password, 429 rate limit) must not let a run carry on signed out.
  const me = await page.evaluate(async () => (await fetch('/api/v1/auth/me', { credentials: 'include' })).status);
  if (me !== 200) throw new Error(`sign-in as ${email} did not work (GET /auth/me ${me})`);
}

/** Same-origin API call from the page (uses its cookies). */
export const api = (page, method, path, body) =>
  page.evaluate(
    async (method, path, body) => {
      const r = await fetch(`/api/v1${path}`, {
        method,
        credentials: 'include',
        headers: body !== undefined ? { 'Content-Type': 'application/json' } : {},
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      return { status: r.status, body: await r.json().catch(() => null) };
    },
    method,
    path,
    body,
  );

export async function go(page, path, settle = 900) {
  await page.goto(`${BASE}${path}`, { waitUntil: 'networkidle0' });
  await wait(settle);
}
export const mainText = (page) => page.evaluate(() => (document.querySelector('main') ?? document.body).innerText);
export const bodyText = (page) => page.evaluate(() => document.body.innerText);

/** Click the first visible element matching `selector` whose text (or aria-label) matches. */
export async function clickText(page, selector, text, { exact = false } = {}) {
  const ok = await page.evaluate(
    (selector, text, exact) => {
      const want = (s) => (exact ? s.trim() === text : s.includes(text));
      const el = [...document.querySelectorAll(selector)].find((e) => {
        const label = `${e.innerText ?? ''}`.trim() || e.getAttribute('aria-label') || '';
        return want(label) && e.offsetParent !== null;
      });
      if (!el) return false;
      el.scrollIntoView({ block: 'center' });
      el.click();
      return true;
    },
    selector,
    text,
    exact,
  );
  if (!ok) throw new Error(`no ${selector} with text "${text}"`);
  return ok;
}

/** Type into the input / textarea whose <label> text starts with `label`. */
export async function fillLabel(page, label, value) {
  const handle = await page.evaluateHandle((label) => {
    const l = [...document.querySelectorAll('label')].find((x) => x.innerText.trim().toLowerCase().startsWith(label.toLowerCase()));
    if (!l) return null;
    return l.control ?? l.querySelector('input, textarea, select') ?? (l.htmlFor ? document.getElementById(l.htmlFor) : null);
  }, label);
  const el = handle.asElement();
  if (!el) throw new Error(`no field labelled "${label}"`);
  await el.click({ clickCount: 3 });
  await el.type(String(value));
}

/** Choose an option in the <select> with this accessible label (aria-label, <label> or sr-only text). */
export async function selectByLabel(page, label, value) {
  const ok = await page.evaluate(
    (label, value) => {
      const sel = [...document.querySelectorAll('select')].find((s) => {
        const names = [s.getAttribute('aria-label'), s.labels?.[0]?.innerText, s.closest('label')?.innerText].filter(Boolean);
        return names.some((n) => n.toLowerCase().includes(label.toLowerCase())) && s.offsetParent !== null;
      });
      if (!sel) return false;
      const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set;
      setter.call(sel, value);
      sel.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    },
    label,
    value,
  );
  if (!ok) throw new Error(`no select labelled "${label}"`);
}

/** API calls the page made since `from` (an index into page.qa.api). */
export const callsSince = (page, from, match) => page.qa.api.slice(from).filter((c) => c.url.startsWith(match));
export const params = (url) => Object.fromEntries(new URL(url, 'http://x').searchParams);

export async function shot(page, name) {
  await page.screenshot({ path: fileURLToPath(new URL(`./shots/${name}.png`, OUT)) });
}
