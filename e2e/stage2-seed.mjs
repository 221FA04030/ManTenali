// TEMPORARY (Stage 2 audit): adds records the demo database lacks, through the real API, on the LOCAL demo only.
import { BASE } from './lib.mjs';

if (!/localhost|127\.0\.0\.1/.test(BASE)) throw new Error('local demo only');

async function signIn(email, password) {
  const r = await fetch(`${BASE}/api/v1/auth/login`, { method: "POST", headers: { "Content-Type": "application/json", Origin: BASE }, body: JSON.stringify({ email, password }) });
  const cookie = r.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
  if (r.status !== 200) throw new Error(`login ${email} ${r.status}`);
  return async (method, path, body) => {
    const res = await fetch(`${BASE}/api/v1${path}`, { method, headers: { cookie, Origin: BASE, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const json = await res.json().catch(() => null);
    if (res.status >= 400) console.log(`${method} ${path} -> ${res.status}`, JSON.stringify(json?.error ?? json).slice(0, 600));
    return json?.data;
  };
}


const owner = await signIn('owner@demo.example', 'DemoOwner#2026');
const admin = await signIn('admin@demo.example', 'DemoAdmin#2026');

const user = await signIn('user@demo.example', 'DemoUser#2026');
const base = { location: { area: 'Kollipara' }, contact: { phone: '9876543210' }, declaration: true, negotiable: true, submit: true };
const ads = [
  { title: 'Redmi Note 12, 6 GB RAM, box and charger', description: 'Used for one year, no scratches, battery health good. Box, bill and charger included.', category: 'mobiles', subcategory: 'smartphones', listingType: 'sale', price: 8500, condition: 'good', attributes: { brand: 'Xiaomi', model: 'Redmi Note 12' } },
  { title: 'Honda Activa 6G for rent', description: 'Well maintained scooter for daily rent. Helmet included, fuel not included. ID needed.', category: 'vehicles', subcategory: 'scooters', listingType: 'rent', price: 400, priceUnit: 'day', condition: 'good', attributes: { brand: 'Honda', model: 'Activa 6G', year: 2022, fuel: 'petrol', rentalAvailability: 'available' } },
  { title: 'Bajaj Pulsar 150 bike for rent', description: 'Pulsar 150 for daily rent near the bus stand. Helmet included, fuel not included.', category: 'vehicles', subcategory: 'motorcycles', listingType: 'rent', price: 500, priceUnit: 'day', condition: 'good', attributes: { brand: 'Bajaj', model: 'Pulsar 150', year: 2021, fuel: 'petrol', rentalAvailability: 'weekends' } },
  { title: 'Maruti Swift Dzire car for rent', description: 'Self-drive Swift Dzire, clean and serviced. Daily rent; driver can be arranged on request.', category: 'vehicles', subcategory: 'cars', listingType: 'rent', price: 2200, priceUnit: 'day', condition: 'good', attributes: { brand: 'Maruti Suzuki', model: 'Swift Dzire', year: 2020, fuel: 'petrol', rentalAvailability: 'on_request' } },
  { title: 'Hero Splendor Plus, single owner', description: 'Single owner, all papers clear, insurance valid till next year. Good mileage.', category: 'vehicles', subcategory: 'motorcycles', listingType: 'sale', price: 42000, condition: 'good', attributes: { brand: 'Hero', model: 'Splendor Plus', year: 2019, kmDriven: 31000, fuel: 'petrol', owners: 1 } },
];
let n = 0;
for (const ad of ads) {
  const l = await user('POST', '/marketplace/listings', { ...base, ...ad });
  if (l && (await admin('POST', `/admin/marketplace/${l.id}/approve`, {}))) n += 1;
}
console.log('ads created and approved:', n);
const mine = await owner('GET', '/businesses/mine'); console.log(mine.map((b) => b.name + ' ' + b.status).join(' | ')); const biz = mine.find((b) => b.status === 'published');
const day = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const offer = await owner('POST', '/offers', { businessId: biz.id, title: 'Weekday lunch: 10% off', description: 'Ten percent off every lunch order on weekdays.', discountLabel: '10% off', terms: 'Weekdays only, show college ID at the counter.', validFrom: day(0), validTo: day(20) });
console.log('offer', offer?.id ?? 'not created', 'status', offer?.status);
