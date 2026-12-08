// API latency: each main read endpoint N times; median / p95 of the total time and of the server's
// own Server-Timing (app and database). Read-only GET requests.
//   API_BASE=http://localhost:4055/api/v1 node e2e/api-latency.mjs                 (local demo)
//   API_BASE=https://mantenali-3.onrender.com/api/v1 ORIGIN=https://manatenali.vercel.app N=8 node e2e/api-latency.mjs
import { writeFileSync } from 'node:fs';

const BASE = process.env.API_BASE ?? 'http://localhost:4055/api/v1';
const N = Number(process.env.N ?? 20);
const headers = process.env.ORIGIN ? { Origin: process.env.ORIGIN } : {};
const ENDPOINTS = [
  '/health', '/home', '/categories?type=business', '/businesses?kind=service&limit=20', '/businesses?kind=food&foodType=ice-cream,sweets-desserts&limit=20',
  '/businesses/food-types', '/marketplace/categories', '/marketplace/home', '/marketplace/listings?limit=20', '/marketplace/listings?category=mobiles&limit=20',
  '/marketplace/housing?kind=hostel&limit=20', '/posts?limit=20', '/news?limit=20', '/offers?limit=20', '/events?limit=20', '/search?q=biryani',
];
const pct = (xs, p) => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))];
};
const timing = (h, name) => Number(new RegExp(`${name};dur=([\\d.]+)`).exec(h ?? '')?.[1] ?? NaN);

const rows = [];
for (const path of ENDPOINTS) {
  const total = [];
  const app = [];
  const db = [];
  let status = 0;
  let bytes = 0;
  let dbDesc = '';
  let first = null; // the first call: before the server's response cache has it
  for (let i = 0; i < N + 1; i += 1) {
    const t = performance.now();
    const r = await fetch(`${BASE}${path}`, { headers });
    const body = await r.arrayBuffer();
    const ms = performance.now() - t;
    status = r.status;
    bytes = body.byteLength;
    if (i === 0) {
      const st0 = r.headers.get('server-timing');
      first = { ms: Math.round(ms), serverMs: Math.round(timing(st0, 'app')) || null, db: /desc="([^"]+)"/.exec(st0 ?? '')?.[1] ?? '' };
      continue; // later calls: warm connections and caches
    }
    total.push(ms);
    const st = r.headers.get('server-timing');
    app.push(timing(st, 'app') || timing(st, 'total'));
    db.push(timing(st, 'db'));
    dbDesc = /desc="([^"]+)"/.exec(st ?? '')?.[1] ?? '';
  }
  const ok = (xs) => xs.filter((x) => Number.isFinite(x));
  const row = {
    path, status, kb: Number((bytes / 1024).toFixed(1)),
    first,
    medianMs: Math.round(pct(total, 50)), p95Ms: Math.round(pct(total, 95)),
    serverMedianMs: ok(app).length ? Math.round(pct(ok(app), 50)) : null,
    dbMedianMs: ok(db).length ? Math.round(pct(ok(db), 50)) : null,
    db: dbDesc,
  };
  rows.push(row);
  console.log(JSON.stringify(row));
}
const file = process.env.OUT ?? 'api-latency.json';
writeFileSync(new URL(`./results/${file}`, import.meta.url), JSON.stringify({ base: BASE, n: N, when: new Date().toISOString(), rows }, null, 2));
console.log('saved', file);
