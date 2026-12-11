import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { buildTestApp, connectTestDb, disconnectTestDb, clearTestDb } from '../../tests/helpers.js';
import { loginAs, createCategory, createBusiness } from '../../tests/factories.js';
import { Business } from './businesses.model.js';

/*
 * Retired business features (Health & Medical, Local Businesses) must not appear
 * anywhere public, and their stored listings must be kept untouched.
 */

let app;
let health;
let hospitals;
let dental;
let education;
let schools;
let food;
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
  await createCategory({ slug: 'restaurants', name: { en: 'Restaurants' }, parentId: food._id });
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

const list = async (query) => (await request(app).get('/api/v1/businesses').query(query)).body;
const names = (body) => body.data.map((b) => b.name);
const searchNames = async (query) => (await request(app).get('/api/v1/search').query({ type: 'business', ...query })).body.data.groups.business.map((b) => b.name);

describe('retired feature: Health & Medical (removed from the app in December 2026)', () => {
  it('its categories are not offered, and new hospital listings are refused', async () => {
    const cats = (await request(app).get('/api/v1/categories').query({ type: 'business' })).body.data.map((c) => c.slug);
    for (const slug of ['health-medical', 'hospitals', 'dental-clinics']) expect(cats).not.toContain(slug);
    const { agent } = await loginAs(app, 'user');
    expect((await agent.post('/api/v1/businesses/submissions').send(hospital('Sai Hospital', 'Bose Road'))).status).toBe(400);
  });

  it('existing hospitals and clinics are kept in the database but never shown publicly', async () => {
    await createBusiness({ name: 'Sai Hospital', slug: 'sai-hospital', categoryId: health._id, subcategoryId: hospitals._id });
    await createBusiness({ name: 'Smile Dental', categoryId: health._id, subcategoryId: dental._id });
    await createBusiness({ name: 'Sai School', categoryId: education._id, subcategoryId: schools._id });

    expect(names(await list({}))).toEqual(['Sai School']);
    expect(names(await list({ categoryId: String(health._id) }))).toEqual([]);
    expect(names(await list({ subcategoryId: String(dental._id) }))).toEqual([]);
    expect(await searchNames({ q: 'sai' })).toEqual(['Sai School']);
    const suggest = (await request(app).get('/api/v1/search/suggest').query({ q: 'sai' })).body.data.businesses;
    expect(suggest.map((b) => b.name)).toEqual(['Sai School']);
    expect((await request(app).get('/api/v1/businesses/sai-hospital')).status).toBe(404);
    expect(await Business.countDocuments({ categoryId: health._id, status: 'published' })).toBe(2); // data untouched
  });
});

describe('retired feature: Local Businesses (Food & Dining came back as Food & Drinks)', () => {
  it('its categories are not offered, and new listings in it are refused', async () => {
    const cats = (await request(app).get('/api/v1/categories').query({ type: 'business' })).body.data.map((c) => c.slug);
    expect(cats).toEqual(expect.arrayContaining(['education', 'schools', 'food-dining', 'restaurants']));
    for (const slug of ['shopping', 'grocery-kirana']) expect(cats).not.toContain(slug);
    const { agent } = await loginAs(app, 'user');
    const res = await agent
      .post('/api/v1/businesses/submissions')
      .send({ ...hospital('Kirana Corner', 'Bose Road'), categoryId: String(shopping._id), subcategoryId: String(grocery._id) });
    expect(res.status).toBe(400);
    const school = await agent
      .post('/api/v1/businesses/submissions')
      .send({ ...hospital('Bright School', 'Bose Road'), categoryId: String(education._id), subcategoryId: String(schools._id) });
    expect(school.status).toBe(201); // a category still offered works
    expect(res.status).toBe(400);
  });

  it('its existing listings are kept in the database but never shown publicly', async () => {
    const kirana = await createBusiness({ name: 'Padma Kirana', slug: 'padma-kirana', kind: 'shop', categoryId: shopping._id, subcategoryId: grocery._id });
    await createBusiness({ name: 'Padma School', categoryId: education._id, subcategoryId: schools._id });

    expect(names(await list({}))).toEqual(['Padma School']);
    expect(names(await list({ categoryId: String(shopping._id) }))).toEqual([]);
    expect(await searchNames({ q: 'padma' })).toEqual(['Padma School']);
    const suggest = (await request(app).get('/api/v1/search/suggest').query({ q: 'padma' })).body.data;
    expect(suggest.businesses.map((b) => b.name)).toEqual(['Padma School']);
    expect((await request(app).get('/api/v1/businesses/padma-kirana')).status).toBe(404);
    expect(await Business.exists({ _id: kirana._id, status: 'published' })).toBeTruthy(); // data untouched
  });

  it('an admin can still open such a listing, marked not public, so the page does not ask for its reviews and offers', async () => {
    await createBusiness({ name: 'Padma Kirana', slug: 'padma-kirana', kind: 'shop', categoryId: shopping._id, subcategoryId: grocery._id });
    await createBusiness({ name: 'Padma School', slug: 'padma-school', categoryId: education._id, subcategoryId: schools._id });
    const { agent } = await loginAs(app, 'admin');
    const kirana = await agent.get('/api/v1/businesses/padma-kirana');
    expect(kirana.status).toBe(200);
    expect(kirana.body.data).toMatchObject({ status: 'published', isPublic: false }); // published, but its category is retired
    expect((await agent.get(`/api/v1/businesses/${kirana.body.data.id}/reviews`)).status).toBe(404);
    const school = await agent.get('/api/v1/businesses/padma-school');
    expect(school.body.data).toMatchObject({ status: 'published', isPublic: true });
    expect((await request(app).get('/api/v1/businesses/padma-school')).body.data.isPublic).toBe(true);
  });
});
