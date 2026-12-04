import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { buildTestApp, connectTestDb, disconnectTestDb, clearTestDb } from '../../tests/helpers.js';
import { loginAs, createCategory, createBusiness } from '../../tests/factories.js';
import { Business } from './businesses.model.js';

/*
 * Hospitals (Health & Medical) uploaded by people must show in the Hospital
 * section and in search by the same rules; and the retired Food & Dining and
 * Local Businesses features must not appear anywhere public.
 */

let app;
let health;
let hospitals;
let dental;
let education;
let schools;
let food;
let restaurants;
let shopping;
let grocery;
beforeAll(async () => {
  await connectTestDb();
  app = buildTestApp();
});
afterAll(disconnectTestDb);
beforeEach(async () => {
  await clearTestDb();
  health = await createCategory({ slug: 'health-medical', name: { en: 'Health & Medical' } });
  hospitals = await createCategory({ slug: 'hospitals', name: { en: 'Hospitals' }, parentId: health._id });
  dental = await createCategory({ slug: 'dental-clinics', name: { en: 'Dental Clinics' }, parentId: health._id });
  education = await createCategory({ slug: 'education', name: { en: 'Education' } });
  schools = await createCategory({ slug: 'schools', name: { en: 'Schools' }, parentId: education._id });
  food = await createCategory({ slug: 'food-dining', name: { en: 'Food & Dining' } });
  restaurants = await createCategory({ slug: 'restaurants', name: { en: 'Restaurants' }, parentId: food._id });
  shopping = await createCategory({ slug: 'shopping', name: { en: 'Shopping' } });
  grocery = await createCategory({ slug: 'grocery-kirana', name: { en: 'Grocery' }, parentId: shopping._id });
});

const hospital = (name, area) => ({
  name,
  categoryId: String(health._id),
  subcategoryId: String(hospitals._id),
  description: 'General and emergency care',
  address: { line: 'Main Road', area, pincode: '522201' },
  location: { lat: 16.2401, lng: 80.6452 },
  contact: { phone: '+91 98765 43210' },
  submit: true,
});

async function upload(body) {
  const { agent } = await loginAs(app, 'user');
  const res = await agent.post('/api/v1/businesses/submissions').send(body);
  expect(res.status).toBe(201);
  return res.body.data;
}

const list = async (query) => (await request(app).get('/api/v1/businesses').query(query)).body;
const names = (body) => body.data.map((b) => b.name);
const searchNames = async (query) => (await request(app).get('/api/v1/search').query({ type: 'business', ...query })).body.data.groups.business.map((b) => b.name);

describe('hospital uploads: Hospital section and search agree', () => {
  it('an upload is saved with its category, is hidden while pending or rejected, and appears in the section and search once approved', async () => {
    const sai = await upload(hospital('Sai Hospital', 'Bose Road'));
    const ravi = await upload(hospital('Ravi Hospital', 'Kothapeta'));
    expect(sai).toMatchObject({ status: 'pending', category: { slug: 'health-medical' }, subcategory: { slug: 'hospitals' } });

    // Pending: nowhere public.
    expect(names(await list({ categoryId: String(health._id) }))).toEqual([]);
    expect(await searchNames({ q: 'sai hospital' })).toEqual([]);
    expect((await request(app).get(`/api/v1/businesses/${sai.slug}`)).status).toBe(404);

    const admin = await loginAs(app, 'admin');
    expect((await admin.agent.post(`/api/v1/admin/submissions/${sai.id}/approve`)).status).toBe(200);
    expect((await admin.agent.post(`/api/v1/admin/submissions/${ravi.id}/reject`).send({ reason: 'Could not verify the phone number' })).status).toBe(200);

    // Approved: in the Health & Medical section, its Hospitals section, search and suggestions. Rejected: nowhere.
    expect(names(await list({ categoryId: String(health._id) }))).toEqual(['Sai Hospital']);
    expect(names(await list({ categoryId: String(health._id), subcategoryId: String(hospitals._id) }))).toEqual(['Sai Hospital']);
    expect(await searchNames({ q: 'sai hospital' })).toEqual(['Sai Hospital']);
    expect(await searchNames({ q: 'ravi hospital' })).toEqual([]);
    const suggest = (await request(app).get('/api/v1/search/suggest').query({ q: 'sai' })).body.data.businesses;
    expect(suggest.map((b) => b.name)).toEqual(['Sai Hospital']);
    const detail = (await request(app).get(`/api/v1/businesses/${sai.slug}`)).body.data;
    expect(detail).toMatchObject({ name: 'Sai Hospital', category: { slug: 'health-medical' }, subcategory: { slug: 'hospitals' } });
  });

  it('the chosen area never hides a hospital (town-wide): that area comes first, in the list and in search alike', async () => {
    await createBusiness({ name: 'Bose Road Hospital', categoryId: health._id, subcategoryId: hospitals._id, address: { line: 'x', area: 'Bose Road' } });
    await createBusiness({ name: 'Kothapeta Hospital', categoryId: health._id, subcategoryId: hospitals._id, address: { line: 'x', area: 'Kothapeta' } });
    await createBusiness({ name: 'Kothapeta School', categoryId: education._id, subcategoryId: schools._id, address: { line: 'x', area: 'Kothapeta' } });
    await createBusiness({ name: 'Bose Road School', categoryId: education._id, subcategoryId: schools._id, address: { line: 'x', area: 'Bose Road' } });

    const section = await list({ categoryId: String(health._id), area: 'Kothapeta' });
    expect(names(section)).toEqual(['Kothapeta Hospital', 'Bose Road Hospital']); // the chosen area first
    expect(section.meta).toMatchObject({ total: 2, totalPages: 1 });
    expect(await searchNames({ q: 'bose road hospital', area: 'Kothapeta' })).toEqual(['Bose Road Hospital']);
    // Other features still filter by the area.
    expect(names(await list({ categoryId: String(education._id), area: 'Kothapeta' }))).toEqual(['Kothapeta School']);
    expect(await searchNames({ q: 'school', area: 'Kothapeta' })).toEqual(['Kothapeta School']);
  });

  it('a subcategory works as a section (also when sent as categoryId), and records stay under their own hospital type', async () => {
    await createBusiness({ name: 'City Hospital', categoryId: health._id, subcategoryId: hospitals._id });
    await createBusiness({ name: 'Smile Dental', categoryId: health._id, subcategoryId: dental._id });
    expect(names(await list({ categoryId: String(hospitals._id) }))).toEqual(['City Hospital']);
    expect(names(await list({ subcategoryId: String(dental._id) }))).toEqual(['Smile Dental']);
    expect(names(await list({ categoryId: String(health._id), subcategoryId: String(dental._id) }))).toEqual(['Smile Dental']);
  });

  it('paginates and sorts the section without duplicates', async () => {
    for (let i = 0; i < 5; i += 1) {
      await createBusiness({ name: `Hospital ${i}`, categoryId: health._id, subcategoryId: hospitals._id, ratingAvg: i, ratingCount: 1, address: { line: 'x', area: i % 2 ? 'Kothapeta' : 'Bose Road' } });
    }
    const seen = [];
    for (const page of [1, 2, 3]) {
      const body = await list({ categoryId: String(health._id), area: 'Kothapeta', sort: 'rating', page, limit: 2 });
      expect(body.meta).toMatchObject({ total: 5, totalPages: 3 });
      seen.push(...names(body));
    }
    // Kothapeta (1, 3) first by rating, then the rest by rating; each exactly once.
    expect(seen).toEqual(['Hospital 3', 'Hospital 1', 'Hospital 4', 'Hospital 2', 'Hospital 0']);
  });

  it('the same hospital cannot be uploaded twice in the same area', async () => {
    await upload(hospital('Sai Hospital', 'Bose Road'));
    const { agent } = await loginAs(app, 'user');
    const again = await agent.post('/api/v1/businesses/submissions').send(hospital('Sai  hospital', 'Bose Road'));
    expect(again.status).toBe(409);
  });
});

describe('retired features: Food & Dining and Local Businesses', () => {
  it('their categories are not offered, and new listings in them are refused', async () => {
    const cats = (await request(app).get('/api/v1/categories').query({ type: 'business' })).body.data.map((c) => c.slug);
    expect(cats).toEqual(expect.arrayContaining(['health-medical', 'hospitals', 'education']));
    for (const slug of ['food-dining', 'restaurants', 'shopping', 'grocery-kirana']) expect(cats).not.toContain(slug);
    const { agent } = await loginAs(app, 'user');
    const res = await agent
      .post('/api/v1/businesses/submissions')
      .send({ ...hospital('Tiffin Corner', 'Bose Road'), categoryId: String(food._id), subcategoryId: String(restaurants._id) });
    expect(res.status).toBe(400);
  });

  it('their existing listings are kept in the database but never shown publicly', async () => {
    const meals = await createBusiness({ name: 'Padma Meals', slug: 'padma-meals', kind: 'food', categoryId: food._id, subcategoryId: restaurants._id });
    await createBusiness({ name: 'Padma Kirana', kind: 'shop', categoryId: shopping._id, subcategoryId: grocery._id });
    await createBusiness({ name: 'Padma Hospital', categoryId: health._id, subcategoryId: hospitals._id });

    expect(names(await list({}))).toEqual(['Padma Hospital']);
    expect(names(await list({ categoryId: String(food._id) }))).toEqual([]);
    expect(await searchNames({ q: 'padma' })).toEqual(['Padma Hospital']);
    expect(await searchNames({ q: 'restaurants' })).toEqual([]);
    const suggest = (await request(app).get('/api/v1/search/suggest').query({ q: 'padma' })).body.data;
    expect(suggest.businesses.map((b) => b.name)).toEqual(['Padma Hospital']);
    expect((await request(app).get('/api/v1/businesses/padma-meals')).status).toBe(404);
    expect(await Business.exists({ _id: meals._id, status: 'published' })).toBeTruthy(); // data untouched
  });
});
