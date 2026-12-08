import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { buildTestApp, connectTestDb, disconnectTestDb, clearTestDb } from '../../tests/helpers.js';
import { loginAs, createCategory, createBusiness } from '../../tests/factories.js';

/*
 * Food & Drinks: food businesses (the Food & Dining main category) are listed by food
 * type, with veg / price filters, per-type counts from real records only, and owners
 * add them like any listing (at least one food type to go live).
 */

let app;
let food;
let restaurants;
let bakeries;
let health;
let hospitals;
beforeAll(async () => {
  await connectTestDb();
  app = buildTestApp();
});
afterAll(disconnectTestDb);
beforeEach(async () => {
  await clearTestDb();
  food = await createCategory({ slug: 'food-dining', name: { en: 'Food & Dining' } });
  restaurants = await createCategory({ slug: 'restaurants', name: { en: 'Restaurants' }, parentId: food._id });
  bakeries = await createCategory({ slug: 'sweets-bakery', name: { en: 'Sweets & Bakery' }, parentId: food._id });
  health = await createCategory({ slug: 'health-medical', name: { en: 'Health & Medical' } });
  hospitals = await createCategory({ slug: 'hospitals', name: { en: 'Hospitals' }, parentId: health._id });
});

const eatery = (name, foodFields, extra = {}) =>
  createBusiness({ name, slug: name.toLowerCase().replace(/\W+/g, '-'), kind: 'food', categoryId: food._id, subcategoryId: restaurants._id, food: foodFields, ...extra });

const list = async (query) => (await request(app).get('/api/v1/businesses').query(query)).body;
const names = (body) => body.data.map((b) => b.name).sort();
const counts = async () => Object.fromEntries((await request(app).get('/api/v1/businesses/food-types')).body.data.types.map((t) => [t.key, t.count]));

const submission = (overrides = {}) => ({
  name: 'Sri Lakshmi Tiffins',
  categoryId: String(food._id),
  subcategoryId: String(restaurants._id),
  description: 'Idli, dosa and vada every morning.',
  address: { line: 'Bose Road', area: 'Bose Road', pincode: '522201' },
  location: { lat: 16.2401, lng: 80.6452 },
  contact: { phone: '+91 98765 43210' },
  food: { cuisines: ['south-indian'], isVegFriendly: true, menu: [{ section: 'Tiffins', items: [{ name: 'Idli (2)', price: 30, isVeg: true }] }] },
  priceRange: 1,
  submit: true,
  ...overrides,
});

describe('Food & Drinks listings', () => {
  it('lists food businesses by food type, older cuisines under the matching types, with veg and price filters', async () => {
    await eatery('Paradise Biryani Point', { cuisines: ['biryani', 'north-indian'], isVegFriendly: false }, { priceRange: 2 });
    await eatery('Annapurna Tiffins', { cuisines: ['andhra'], isVegFriendly: true }, { priceRange: 1 }); // older cuisine
    await eatery('Cake Corner', { cuisines: ['bakery-sweets'], isVegFriendly: true }, { subcategoryId: bakeries._id }); // older cuisine
    await eatery('Hidden Biryani', { cuisines: ['biryani'] }, { status: 'draft' }); // not published
    await createBusiness({ name: 'City Hospital', kind: 'service', categoryId: health._id, subcategoryId: hospitals._id });

    expect(names(await list({ foodType: 'biryani' }))).toEqual(['Paradise Biryani Point']);
    expect(names(await list({ foodType: 'south-indian' }))).toEqual(['Annapurna Tiffins']);
    expect(names(await list({ foodType: 'bakery-cakes' }))).toEqual(['Cake Corner']);
    expect(names(await list({ foodType: 'sweets-desserts' }))).toEqual(['Cake Corner']);
    expect(names(await list({ foodType: 'ice-cream' }))).toEqual([]);
    expect(names(await list({ kind: 'food', veg: 'true' }))).toEqual(['Annapurna Tiffins', 'Cake Corner']);
    expect(names(await list({ kind: 'food', priceRange: 2 }))).toEqual(['Paradise Biryani Point']);
    expect(names(await list({ kind: 'food' }))).toEqual(['Annapurna Tiffins', 'Cake Corner', 'Paradise Biryani Point']);
    expect((await request(app).get('/api/v1/businesses').query({ foodType: 'pasta' })).status).toBe(400);
    // Several types at once (Home's combined categories): places serving any of them, each once.
    expect(names(await list({ foodType: 'ice-cream,sweets-desserts' }))).toEqual(['Cake Corner']);
    expect(names(await list({ foodType: 'biryani,south-indian' }))).toEqual(['Annapurna Tiffins', 'Paradise Biryani Point']);
    expect((await request(app).get('/api/v1/businesses').query({ foodType: 'biryani,pasta' })).status).toBe(400);
    expect((await request(app).get('/api/v1/businesses').query({ foodType: 'biryani,ice-cream,tea-coffee,chinese,cool-drinks' })).status).toBe(400);
  });

  it('cards carry the food types, a short description and the lowest menu price (never the whole menu)', async () => {
    await eatery(
      'Paradise Biryani Point',
      {
        cuisines: ['biryani'],
        menu: [
          { section: 'Biryani', items: [{ name: 'Chicken biryani', price: 180 }, { name: 'Veg biryani', price: 120, isVeg: true }] },
          { section: 'Drinks', items: [{ name: 'Lassi', price: 40, isVeg: true }] },
        ],
      },
      { description: `Dum biryani cooked fresh every afternoon. ${'Family packs and parcels available. '.repeat(8)}` },
    );
    const [card] = (await list({ foodType: 'biryani' })).data;
    expect(card.food).toMatchObject({ cuisines: ['biryani'], isVegFriendly: false, fromPrice: 40 });
    expect(card.food.summary.length).toBeLessThanOrEqual(140);
    expect(card.food.summary).toMatch(/^Dum biryani cooked fresh/);
    expect(card.food.menu).toBeUndefined();
    const detail = (await request(app).get('/api/v1/businesses/paradise-biryani-point')).body.data;
    expect(detail.food.menu).toHaveLength(2);
  });

  it('counts listings per food type from published records only (each listing once per type)', async () => {
    expect(Object.values(await counts()).every((n) => n === 0)).toBe(true);
    await eatery('Juice World', { cuisines: ['fresh-juices', 'milkshakes'] });
    await eatery('Old Cool Drinks Shop', { cuisines: ['juices-beverages'] }); // older: fresh juices and cool drinks
    await eatery('Draft Juice', { cuisines: ['fresh-juices'] }, { status: 'draft' });
    const c = await counts();
    expect(c).toMatchObject({ 'fresh-juices': 2, milkshakes: 1, 'cool-drinks': 1, biryani: 0 });
    expect(Object.keys(c)).toHaveLength(14);
  });

  it('anyone signed in can add a food listing: it becomes kind "food", and needs a food type to go live', async () => {
    const { agent } = await loginAs(app, 'user');
    const none = await agent.post('/api/v1/businesses/submissions').send(submission({ food: { cuisines: [] } }));
    expect(none.status).toBe(400);
    expect(none.body.error.details).toEqual(expect.arrayContaining([expect.objectContaining({ field: 'body.food.cuisines' })]));

    const res = await agent.post('/api/v1/businesses/submissions').send(submission({ kind: 'service' }));
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ kind: 'food', status: 'published', priceRange: 1 });
    expect(res.body.data.food).toMatchObject({ cuisines: ['south-indian'], isVegFriendly: true });
    expect(names(await list({ foodType: 'south-indian' }))).toEqual(['Sri Lakshmi Tiffins']);

    // A draft may be saved without types; publishing it then asks for one.
    const draft = await agent.post('/api/v1/businesses/submissions').send(submission({ name: 'Ravi Bakery', submit: false, food: undefined }));
    expect(draft.status).toBe(201);
    expect((await agent.post(`/api/v1/businesses/${draft.body.data.id}/submit`)).status).toBe(400);
  });

  it('food types must be known ones, each once, at most eight', async () => {
    const { agent } = await loginAs(app, 'user');
    for (const cuisines of [['pasta'], ['biryani', 'biryani'], ['biryani', 'chinese', 'fast-food', 'pizza-burgers', 'ice-cream', 'milkshakes', 'tea-coffee', 'cool-drinks', 'fresh-juices']]) {
      expect((await agent.post('/api/v1/businesses/submissions').send(submission({ food: { cuisines } }))).status).toBe(400);
    }
  });
});
