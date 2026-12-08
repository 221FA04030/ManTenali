import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { buildTestApp, connectTestDb, disconnectTestDb, clearTestDb } from '../../tests/helpers.js';
import { loginAs, createCategory, createBusiness } from '../../tests/factories.js';
import { Event } from '../events/events.model.js';
import { Offer } from '../offers/offers.model.js';
import { Listing } from '../marketplace/marketplace.model.js';

/*
 * QA matrix: every discovery list applies category and location together, on
 * the server, with no fallback to unrelated records. "Location" in Mana Tenali
 * is a Tenali area (exact match) or Near me (GPS point + radius, max 10 km in the
 * app). Health & Medical is town-wide by design (an area orders, never hides).
 */

let app;
let cat;
const TENALI = { lat: 16.2379, lng: 80.6444 };
const GUNTUR = { lat: 16.3067, lng: 80.4365 }; // about 23 km away
const point = ({ lat, lng }) => ({ type: 'Point', coordinates: [lng, lat] });
const DAY = 86_400_000;

beforeAll(async () => {
  await connectTestDb();
  app = buildTestApp();
});
afterAll(disconnectTestDb);
beforeEach(async () => {
  await clearTestDb();
  const c = async (slug, parent, type = 'business') => createCategory({ slug, name: { en: slug }, type, ...(parent ? { parentId: parent._id } : {}) });
  cat = {};
  cat.health = await c('health-medical');
  cat.hospitals = await c('hospitals', cat.health);
  cat.clinics = await c('clinics', cat.health);
  cat.education = await c('education');
  cat.schools = await c('schools', cat.education);
  cat.colleges = await c('colleges', cat.education);
  cat.repairs = await c('home-repairs');
  cat.electricians = await c('electricians', cat.repairs);
  cat.fair = await c('fairs', null, 'event');
  cat.music = await c('music', null, 'event');
});

const get = async (path, query) => {
  const res = await request(app).get(`/api/v1${path}`).query(query);
  expect(res.status, JSON.stringify(res.body?.error)).toBe(200);
  return res.body.data;
};
const names = (rows) => rows.map((r) => r.name ?? r.title ?? r.text).sort();

async function directory() {
  const mk = (name, main, sub, area, where = TENALI) => createBusiness({ name, slug: name.toLowerCase().replace(/\W+/g, '-'), categoryId: main._id, subcategoryId: sub._id, kind: 'service', address: { line: 'x', area }, location: point(where) });
  await mk('Kothapeta School', cat.education, cat.schools, 'Kothapeta');
  await mk('Kothapeta College', cat.education, cat.colleges, 'Kothapeta');
  await mk('Bose Road School', cat.education, cat.schools, 'Bose Road');
  await mk('Bose Road Hospital', cat.health, cat.hospitals, 'Bose Road');
  await mk('Kothapeta Clinic', cat.health, cat.clinics, 'Kothapeta');
  await mk('Kothapeta Electrician', cat.repairs, cat.electricians, 'Kothapeta');
  await mk('Guntur School', cat.education, cat.schools, 'Brodipet', GUNTUR);
}

describe('directory (Services, Education, Health): category x location', () => {
  beforeEach(directory);

  it('each category and type returns only its own records', async () => {
    expect(names(await get('/businesses', { categoryId: String(cat.education._id) }))).toEqual(['Bose Road School', 'Guntur School', 'Kothapeta College', 'Kothapeta School']);
    expect(names(await get('/businesses', { categoryId: String(cat.education._id), subcategoryId: String(cat.colleges._id) }))).toEqual(['Kothapeta College']);
    expect(names(await get('/businesses', { categoryId: String(cat.repairs._id) }))).toEqual(['Kothapeta Electrician']);
    expect(names(await get('/businesses', { categoryId: String(cat.health._id), subcategoryId: String(cat.clinics._id) }))).toEqual(['Kothapeta Clinic']);
  });

  it('an area applies together with the category; an area without content is empty (no fallback)', async () => {
    expect(names(await get('/businesses', { categoryId: String(cat.education._id), area: 'Kothapeta' }))).toEqual(['Kothapeta College', 'Kothapeta School']);
    expect(names(await get('/businesses', { categoryId: String(cat.education._id), subcategoryId: String(cat.schools._id), area: 'Bose Road' }))).toEqual(['Bose Road School']);
    expect(await get('/businesses', { categoryId: String(cat.education._id), area: 'Sultanabad' })).toEqual([]);
    expect(await get('/businesses', { categoryId: String(cat.repairs._id), area: 'Bose Road' })).toEqual([]);
  });

  it('Health is town-wide: the area puts its records first and hides none', async () => {
    expect((await get('/businesses', { categoryId: String(cat.health._id), area: 'Kothapeta' })).map((b) => b.name)).toEqual(['Kothapeta Clinic', 'Bose Road Hospital']);
  });

  it('Near me (10 km): from Tenali finds Tenali, not Guntur; from Guntur finds only Guntur; nearest first', async () => {
    const tenali = await get('/businesses', { categoryId: String(cat.education._id), ...TENALI, radiusKm: 10 });
    expect(names(tenali)).toEqual(['Bose Road School', 'Kothapeta College', 'Kothapeta School']);
    const guntur = await get('/businesses', { categoryId: String(cat.education._id), ...GUNTUR, radiusKm: 10 });
    expect(names(guntur)).toEqual(['Guntur School']);
    expect(await get('/businesses', { categoryId: String(cat.repairs._id), ...GUNTUR, radiusKm: 10 })).toEqual([]);
  });

  it('search uses the same area and radius rules', async () => {
    const s = async (q) => (await get('/search', { q: 'school', type: 'business', ...q })).groups.business.map((b) => b.name).sort();
    expect(await s({ area: 'Bose Road' })).toEqual(['Bose Road School']);
    expect(await s({ ...GUNTUR, radiusKm: 10 })).toEqual(['Guntur School']);
    expect(await s({ area: 'Sultanabad' })).toEqual([]);
  });

  it('in-page search (q) works inside a category, type and area, and finds nothing outside it', async () => {
    expect(names(await get('/businesses', { categoryId: String(cat.education._id), q: 'college' }))).toEqual(['Kothapeta College']);
    expect(names(await get('/businesses', { categoryId: String(cat.education._id), q: 'school', area: 'Bose Road' }))).toEqual(['Bose Road School']);
    expect(await get('/businesses', { categoryId: String(cat.health._id), q: 'school' })).toEqual([]);
    expect(names(await get('/businesses', { categoryId: String(cat.health._id), subcategoryId: String(cat.hospitals._id), q: 'hosp' }))).toEqual(['Bose Road Hospital']);
  });

  it('bad coordinates are refused', async () => {
    expect((await request(app).get('/api/v1/businesses').query({ lat: 120, lng: 80 })).status).toBe(400);
    expect((await request(app).get('/api/v1/businesses').query({ lat: 16.2 })).status).toBe(400);
  });
});

describe('Events: category x location', () => {
  beforeEach(async () => {
    let n = 0;
    const ev = (title, categoryId, area, where) =>
      Event.create({
        title, slug: `ev-${++n}`, categoryId, organizerName: 'Org',
        venue: { name: 'Hall', address: 'x', area }, ...(where ? { location: point(where) } : {}),
        startAt: new Date(Date.now() + 2 * DAY), endAt: new Date(Date.now() + 2 * DAY + 3_600_000), status: 'published',
      });
    await ev('Kothapeta Fair', cat.fair._id, 'Kothapeta', TENALI);
    await ev('Kothapeta Concert', cat.music._id, 'Kothapeta', TENALI);
    await ev('Bose Road Fair', cat.fair._id, 'Bose Road', TENALI);
    await ev('Guntur Fair', cat.fair._id, 'Brodipet', GUNTUR);
  });

  it('category and area together; empty area is empty; Near me uses the venue point', async () => {
    expect(names(await get('/events', { categoryId: String(cat.fair._id), area: 'Kothapeta' }))).toEqual(['Kothapeta Fair']);
    expect(names(await get('/events', { area: 'Kothapeta' }))).toEqual(['Kothapeta Concert', 'Kothapeta Fair']);
    expect(await get('/events', { area: 'Sultanabad' })).toEqual([]);
    expect(names(await get('/events', { categoryId: String(cat.fair._id), ...GUNTUR, radiusKm: 10 }))).toEqual(['Guntur Fair']);
    expect(names(await get('/events', { categoryId: String(cat.fair._id), ...TENALI, radiusKm: 10 }))).toEqual(['Bose Road Fair', 'Kothapeta Fair']);
  });
});

describe('Offers: filtered by their business category and place', () => {
  it('category, area and Near me apply through the business', async () => {
    const shopK = await createBusiness({ name: 'K Electric', categoryId: cat.repairs._id, subcategoryId: cat.electricians._id, address: { line: 'x', area: 'Kothapeta' } });
    const shopB = await createBusiness({ name: 'B College', categoryId: cat.education._id, subcategoryId: cat.colleges._id, address: { line: 'x', area: 'Bose Road' } });
    const shopG = await createBusiness({ name: 'G College', categoryId: cat.education._id, subcategoryId: cat.colleges._id, address: { line: 'x', area: 'Brodipet' }, location: point(GUNTUR) });
    const offer = (businessId, title) => Offer.create({ businessId, title, discountLabel: '10% off', terms: 'One per bill.', validFrom: new Date(Date.now() - DAY), validTo: new Date(Date.now() + 5 * DAY), status: 'published' });
    await offer(shopK._id, 'Wiring discount');
    await offer(shopB._id, 'Admission discount');
    await offer(shopG._id, 'Guntur admission discount');
    const titles = (rows) => rows.map((o) => o.title).sort();
    expect(titles(await get('/offers', { area: 'Kothapeta' }))).toEqual(['Wiring discount']);
    expect(titles(await get('/offers', { categoryId: String(cat.education._id) }))).toEqual(['Admission discount', 'Guntur admission discount']);
    expect(titles(await get('/offers', { categoryId: String(cat.education._id), area: 'Bose Road' }))).toEqual(['Admission discount']);
    expect(titles(await get('/offers', { ...GUNTUR, radiusKm: 10 }))).toEqual(['Guntur admission discount']);
    expect(await get('/offers', { area: 'Sultanabad' })).toEqual([]);
  });
});

describe('Marketplace and Community: category x area', () => {
  it('marketplace ads: category, subcategory and area together; empty area is empty', async () => {
    const { user } = await loginAs(app, 'user');
    let n = 0;
    const ad = (category, subcategory, listingType, area) =>
      Listing.create({
        title: `${category} ${subcategory} ${area} ${++n}`, description: 'A test advert with enough words in it.', category, subcategory, listingType,
        price: 1000, priceUnit: 'total', location: { area, city: 'Tenali' }, contact: { phone: '+91 98765 43210' }, sellerId: user._id, status: 'active',
        publishedAt: new Date(), expiresAt: new Date(Date.now() + 30 * DAY),
      });
    await ad('electronics', 'mobile-phones', 'sale', 'Kothapeta');
    await ad('electronics', 'laptops-computers', 'sale', 'Bose Road');
    await ad('furniture', 'sofas-dining', 'sale', 'Kothapeta');
    const list = async (q) => (await get('/marketplace/listings', q)).map((l) => `${l.category}/${l.subcategory}@${l.location?.area ?? l.area}`).sort();
    // An older Electronics > Mobile Phones ad is listed under Mobiles now, not Electronics.
    expect(await list({ category: 'electronics' })).toEqual(['electronics/laptops-computers@Bose Road']);
    expect(await list({ category: 'mobiles', area: 'Kothapeta' })).toEqual(['electronics/mobile-phones@Kothapeta']);
    expect(await list({ area: 'Kothapeta' })).toEqual(['electronics/mobile-phones@Kothapeta', 'furniture/sofas-dining@Kothapeta']);
    expect(await list({ category: 'furniture', area: 'Bose Road' })).toEqual([]);
    expect(await list({ area: 'Sultanabad' })).toEqual([]);
  });

  it('community posts: kind and area together; empty area is empty', async () => {
    const { agent } = await loginAs(app, 'user');
    for (const [kind, area] of [['question', 'Kothapeta'], ['recommendation', 'Kothapeta'], ['question', 'Bose Road']]) {
      expect((await agent.post('/api/v1/posts').send({ kind, area, text: `A ${kind} from ${area} about the new road works.` })).status).toBe(201);
    }
    const feed = async (q) => (await get('/posts', q)).map((p) => `${p.kind}@${p.area}`).sort();
    expect(await feed({ area: 'Kothapeta' })).toEqual(['question@Kothapeta', 'recommendation@Kothapeta']);
    expect(await feed({ kind: 'question', area: 'Bose Road' })).toEqual(['question@Bose Road']);
    expect(await feed({ area: 'Sultanabad' })).toEqual([]);
  });
});
