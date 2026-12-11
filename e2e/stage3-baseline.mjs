/*
 * Stage 3: snapshot of the local demo data (read-only GETs as the demo admin), so every test run
 * starts from, and is compared against, a known state. Usage: node e2e/stage3-baseline.mjs <label>
 * Output: e2e/results/s3-baseline-<label>.json
 */
import { writeFileSync } from 'node:fs';

const API = process.env.QA_API ?? 'http://localhost:4055/api/v1';
const ORIGIN = process.env.QA_BASE ?? 'http://localhost:5174';
const label = process.argv[2] ?? 'snapshot';

const login = await fetch(`${API}/auth/login`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
  body: JSON.stringify({ email: 'admin@demo.example', password: 'DemoAdmin#2026' }),
});
if (login.status !== 200) throw new Error(`admin sign-in ${login.status}`);
const cookie = login.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
const get = async (path) => {
  const r = await fetch(`${API}${path}`, { headers: { Cookie: cookie, Origin: ORIGIN } });
  return r.json();
};
const total = async (path) => (await get(path)).meta?.total ?? null;

const snap = { label, at: new Date().toISOString(), businesses: {}, counts: {} };
for (const s of ['published', 'hidden', 'draft', 'pending', 'rejected', 'archived']) snap.businesses[s] = await total(`/admin/businesses?status=${s}&limit=1`);
snap.businesses.verified = (await get('/admin/businesses?limit=100')).data?.filter((b) => b.isVerified).length ?? null;
snap.counts.users = await total('/admin/users?limit=1');
snap.counts.businessSubmissions = await total('/admin/submissions?limit=1');
snap.counts.eventQueue = await total('/admin/event-submissions?limit=1');
snap.counts.events = await total('/admin/events?limit=1');
snap.counts.reports = await total('/admin/reports?limit=1');
snap.counts.moderationLog = await total('/admin/moderation/audit?limit=1');
snap.counts.adminLog = await total('/admin/audit?limit=1');
snap.counts.publicListings = await total('/marketplace/listings?limit=1');
snap.counts.publicOffers = await total('/offers?limit=1');
snap.counts.posts = await total('/posts?limit=1');
writeFileSync(new URL(`./results/s3-baseline-${label}.json`, import.meta.url), JSON.stringify(snap, null, 1));
console.log(JSON.stringify(snap));
