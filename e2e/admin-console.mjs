// Browser check of the admin console against the demo stack (npm run demo):
// what each role sees, every screen renders without errors, phone + desktop,
// and one real role change through the UI that lands in the audit log.
// Run: node e2e/admin-console.mjs   (results in e2e/results/admin-console.json)
import { fileURLToPath } from 'node:url';
import { BASE, OUT, check, launch, record, saveResults, session, wait } from './lib.mjs';

const DESKTOP = { width: 1366, height: 860 };
const PHONE = { width: 390, height: 844 };
const ACCOUNTS = {
  super_admin: { email: 'admin@demo.example', password: 'DemoAdmin#2026' },
  moderator: { email: 'moderator@demo.example', password: 'DemoStaff#2026' },
  content_manager: { email: 'content@demo.example', password: 'DemoStaff#2026' },
  user: { email: 'user@demo.example', password: 'DemoUser#2026' },
};
const SEES = {
  super_admin: { yes: ['/admin/users', '/admin/roles', '/admin/audit', '/admin/reports', '/admin/news'], no: [] },
  moderator: { yes: ['/admin/users', '/admin/reports', '/admin/moderation'], no: ['/admin/news', '/admin/categories', '/admin/metrics'] },
  content_manager: { yes: ['/admin/news', '/admin/events', '/admin/categories'], no: ['/admin/users', '/admin/reports', '/admin/roles'] },
};
const SCREENS = {
  super_admin: ['/admin', '/admin/users', '/admin/users?status=blocked', '/admin/roles', '/admin/audit', '/admin/audit?view=moderation', '/admin/metrics', '/admin/news', '/admin/reports'],
  moderator: ['/admin', '/admin/users', '/admin/roles', '/admin/audit', '/admin/reports', '/admin/moderation?type=post'],
  content_manager: ['/admin', '/admin/news', '/admin/events', '/admin/categories', '/admin/businesses'],
};
const LAKSHMI = '64d0de000000000000000005';

const go = async (p, path) => {
  await p.goto(`${BASE}${path}`, { waitUntil: 'networkidle0' });
  await wait(300);
};
const navLinks = (p) => p.$$eval('nav[aria-label="Admin navigation"] a', (as) => as.map((a) => a.getAttribute('href')));
const mainText = (p) => p.$eval('main', (m) => m.innerText).catch(() => '');
const shot = (p, name) => p.screenshot({ path: fileURLToPath(new URL(`./shots/console-${name}.png`, OUT)), fullPage: false });

const browser = await launch();
try {
  for (const role of ['super_admin', 'moderator', 'content_manager']) {
    for (const [size, viewport] of [['desktop', DESKTOP], ['phone', PHONE]]) {
      const p = await session(browser, { ...ACCOUNTS[role], viewport });
      if (size === 'desktop') {
        await go(p, '/admin');
        const links = await navLinks(p);
        await check('access', `${role}: sidebar offers only its modules`, () => {
          const missing = SEES[role].yes.filter((h) => !links.includes(h));
          const extra = SEES[role].no.filter((h) => links.includes(h.replace('?x', '')));
          return (!missing.length && !extra.length) || JSON.stringify({ missing, extra });
        });
        for (const h of SEES[role].no) {
          const path = h.replace('?x', '');
          await check('access', `${role}: ${path} refused by direct link`, async () => {
            await go(p, path);
            return /Not allowed/i.test(await mainText(p)) || 'screen opened';
          });
        }
      }
      for (const path of SCREENS[role]) {
        await check('screens', `${role} ${size}: ${path} renders`, async () => {
          const before = p.qa.errors.length;
          await go(p, path);
          const text = await mainText(p);
          const overflow = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
          if (p.qa.errors.length > before) return `page error: ${p.qa.errors.at(-1)}`;
          if (/Something went wrong|Not allowed/i.test(text)) return 'error or refusal shown';
          if (overflow > 1) return `page scrolls sideways by ${overflow}px`;
          return text.trim().length > 30 || 'empty';
        });
      }
      await go(p, '/admin');
      await shot(p, `${role}-${size}`);
      if (size === 'phone' && role === 'super_admin') {
        await check('layout', 'phone: menu opens the sidebar as a drawer', async () => {
          const btn = await p.$('header button[aria-label="Open menu"]');
          if (!btn) return 'no menu button';
          await btn.click();
          await wait(400);
          await shot(p, 'drawer');
          return (await navLinks(p)).includes('/admin/users') || 'drawer has no links';
        });
      }
      await p.ctx.close();
    }
  }

  // A real role change through the UI, then the audit log shows it.
  const sa = await session(browser, { ...ACCOUNTS.super_admin, viewport: DESKTOP });
  await check('roles', 'super admin changes a role: review, confirm, saved, audited', async () => {
    await go(sa, `/admin/users/${LAKSHMI}`);
    const select = await sa.$('#role-choice');
    if (!select) return 'no role selector';
    const current = await sa.$eval('#role-choice', (s) => s.value);
    const target = current === 'user' ? 'support' : 'user';
    await sa.select('#role-choice', target);
    const [review] = await sa.$$('xpath/.//button[normalize-space()="Review change"]');
    await review.click();
    await sa.waitForSelector('[role="dialog"]');
    await sa.type('[role="dialog"] textarea', 'QA console check');
    const [confirm] = await sa.$$('xpath/.//*[@role="dialog"]//button[starts-with(normalize-space(), "Make ")]');
    await confirm.click();
    await sa.waitForFunction(() => !document.querySelector('[role="dialog"]'), { timeout: 8000 });
    await wait(500);
    await shot(sa, 'user-detail');
    await go(sa, '/admin/audit');
    await shot(sa, 'audit');
    const text = await mainText(sa);
    return (text.includes('QA console check') && text.includes('Lakshmi')) || 'change not in the audit log';
  });
  await go(sa, '/admin/roles');
  await shot(sa, 'roles');
  await sa.ctx.close();

  // A regular user never gets the console.
  const u = await session(browser, { ...ACCOUNTS.user, viewport: DESKTOP });
  await check('access', 'regular user is refused /admin', async () => {
    await go(u, '/admin');
    if (u.url().includes('/login')) return 'could not sign in (login rate limit after repeated runs?)';
    return /Not allowed/i.test(await u.evaluate(() => document.body.innerText)) || 'console shown';
  });
  await u.ctx.close();
} catch (e) {
  record('run', 'suite', 'FAIL', String(e?.message ?? e));
} finally {
  console.log(saveResults({}, 'admin-console.json'));
  await browser.close();
}
