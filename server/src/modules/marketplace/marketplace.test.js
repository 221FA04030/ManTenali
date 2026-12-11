import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { buildTestApp, connectTestDb, disconnectTestDb, clearTestDb } from '../../tests/helpers.js';
import { loginAs } from '../../tests/factories.js';
import { Listing } from './marketplace.model.js';

let app;
beforeAll(async () => {
  await connectTestDb();
  app = buildTestApp();
});
afterAll(disconnectTestDb);
beforeEach(clearTestDb);

const photo = (id) => ({ url: `https://res.cloudinary.com/test-cloud/image/upload/v1/mana-tenali/marketplace/${id}.jpg`, publicId: `mana-tenali/marketplace/${id}` });

const phoneAd = (over = {}) => ({
  title: 'Redmi Note 12, 6GB RAM',
  description: 'Used for one year, no scratches, with box and charger. Battery is good.',
  category: 'mobiles',
  subcategory: 'smartphones',
  listingType: 'sale',
  price: 8500,
  negotiable: true,
  condition: 'good',
  images: [photo('p1'), photo('p2')],
  location: { area: 'Hostels' },
  attributes: { brand: 'Redmi', model: 'Note 12' },
  contact: { phone: '+91 98765 43210', whatsapp: '9876543210' },
  submit: true,
  ...over,
});

const roomRent = (over = {}) => ({
  title: 'PG room for two near the campus',
  description: 'Shared room with attached bathroom, Wi-Fi and meals, five minutes from the main gate.',
  category: 'rooms',
  subcategory: 'single-rooms',
  listingType: 'sale', // the subcategory fixes it to rent
  price: 4000,
  priceUnit: 'total',
  location: { area: 'Near campus' },
  attributes: { furnishing: 'furnished', deposit: 5000, bedrooms: 2, breed: 'ignored' },
  contact: { phone: '9876543210' },
  submit: true,
  ...over,
});

async function postAndApprove(seller, body, admin) {
  const created = await seller.post('/api/v1/marketplace/listings').send(body);
  expect(created.status).toBe(201);
  const ok = await admin.post(`/api/v1/admin/marketplace/${created.body.data.id}/approve`).send({});
  expect(ok.status).toBe(200);
  return created.body.data.id;
}

describe('categories', () => {
  it('offers the student categories plus Hostels and Rents (own screens); older town categories are kept, marked legacy, for existing ads', async () => {
    const res = await request(app).get('/api/v1/marketplace/categories');
    expect(res.status).toBe(200);
    const offered = res.body.data.categories.filter((c) => !c.legacy).map((c) => c.key);
    expect(offered).toEqual(['mobiles', 'computers', 'electronics', 'books', 'vehicles', 'furniture', 'hostels', 'rooms', 'bicycles', 'sports', 'fashion', 'household', 'music', 'others']);
    expect(res.body.data.categories.filter((c) => c.legacy).map((c) => c.key)).toEqual(['properties', 'animals', 'agriculture', 'services']);
    expect(res.body.data.categories.filter((c) => c.separate).map((c) => c.key)).toEqual(['hostels', 'rooms']);
    const rooms = res.body.data.categories.find((c) => c.key === 'rooms');
    expect(rooms.subcategories.find((s) => s.key === 'pg-hostels')).toMatchObject({ listingType: 'rent', legacy: true }); // now under Hostels
    const vehicles = res.body.data.categories.find((c) => c.key === 'vehicles');
    expect(vehicles.subcategories.filter((s) => !s.legacy).map((s) => s.key)).toEqual(['motorcycles', 'scooters', 'cars', 'other-vehicles']);
    const electronics = res.body.data.categories.find((c) => c.key === 'electronics');
    expect(electronics.subcategories.find((s) => s.key === 'mobile-phones').legacy).toBe(true);
  });
});

describe('posting and moderation', () => {
  it('signed-in users post; it waits for review, is not public, and goes live when an admin approves', async () => {
    const anon = await request(app).post('/api/v1/marketplace/listings').send(phoneAd());
    expect(anon.status).toBe(401);

    const { agent: seller } = await loginAs(app, 'user');
    const created = await seller.post('/api/v1/marketplace/listings').send(phoneAd());
    expect(created.status).toBe(201);
    expect(created.body.data).toMatchObject({ status: 'pending', isMine: true, price: 8500, priceUnit: 'total' });
    const id = created.body.data.id;

    expect((await request(app).get(`/api/v1/marketplace/listings/${id}`)).status).toBe(404);
    expect((await request(app).get('/api/v1/marketplace/listings')).body.meta.total).toBe(0);
    expect((await seller.get(`/api/v1/marketplace/listings/${id}`)).body.data.status).toBe('pending');

    const { agent: admin } = await loginAs(app, 'admin');
    const queue = await admin.get('/api/v1/admin/marketplace?status=pending');
    expect(queue.body.data.map((l) => l.id)).toEqual([id]);
    expect(queue.body.data[0].seller.email).toMatch(/@example.com$/); // what moderators need
    await admin.post(`/api/v1/admin/marketplace/${id}/approve`).send({}).expect(200);

    const pub = await request(app).get(`/api/v1/marketplace/listings/${id}`);
    expect(pub.status).toBe(200);
    expect(pub.body.data).toMatchObject({ status: 'active', title: 'Redmi Note 12, 6GB RAM', hasWhatsapp: true });
    expect(pub.body.data.contact).toBeUndefined(); // the phone is never in a public response
    expect(pub.body.data.seller.name).toBeTruthy();
    expect(JSON.stringify(pub.body)).not.toMatch(/98765/);
  });

  it('admins reject with a reason the seller reads; the seller edits and sends it again', async () => {
    const { agent: seller } = await loginAs(app, 'user');
    const { agent: admin } = await loginAs(app, 'admin');
    const id = (await seller.post('/api/v1/marketplace/listings').send(phoneAd())).body.data.id;
    expect((await admin.post(`/api/v1/admin/marketplace/${id}/reject`).send({ reason: 'x' })).status).toBe(400);
    await admin.post(`/api/v1/admin/marketplace/${id}/reject`).send({ reason: 'Please add real photos of the phone.' }).expect(200);
    const mine = await seller.get('/api/v1/marketplace/mine');
    expect(mine.body.data[0]).toMatchObject({ status: 'rejected', rejectionReason: 'Please add real photos of the phone.' });
    await seller.patch(`/api/v1/marketplace/listings/${id}`).send({ images: [photo('p3')], submit: true }).expect(200);
    expect((await Listing.findById(id)).status).toBe('pending');
  });

  it('drafts stay private until submitted', async () => {
    const { agent: seller } = await loginAs(app, 'user');
    const draft = await seller.post('/api/v1/marketplace/listings').send(phoneAd({ submit: false }));
    expect(draft.body.data.status).toBe('draft');
    const { agent: admin } = await loginAs(app, 'admin');
    expect((await admin.get('/api/v1/admin/marketplace?status=pending')).body.data).toHaveLength(0);
    await seller.patch(`/api/v1/marketplace/listings/${draft.body.data.id}/status`).send({ status: 'submit' }).expect(200);
    expect((await admin.get('/api/v1/admin/marketplace?status=pending')).body.data).toHaveLength(1);
  });

  it('normal users cannot use the admin APIs', async () => {
    const { agent } = await loginAs(app, 'user');
    expect((await agent.get('/api/v1/admin/marketplace')).status).toBe(403);
    expect((await request(app).get('/api/v1/admin/marketplace')).status).toBe(401);
  });
});

describe('category rules and safety', () => {
  it('rejects unknown categories, a subcategory of another category and server-owned fields', async () => {
    const { agent } = await loginAs(app, 'user');
    expect((await agent.post('/api/v1/marketplace/listings').send(phoneAd({ category: 'weapons' }))).status).toBe(400);
    const wrongSub = await agent.post('/api/v1/marketplace/listings').send(phoneAd({ subcategory: 'textbooks' }));
    expect(wrongSub.status).toBe(400);
    expect((await agent.post('/api/v1/marketplace/listings').send(phoneAd({ status: 'active' }))).status).toBe(400);
    expect((await agent.post('/api/v1/marketplace/listings').send(phoneAd({ featured: true }))).status).toBe(400);
    expect((await agent.post('/api/v1/marketplace/listings').send(phoneAd({ listingType: 'service' }))).status).toBe(400);
  });

  it('rooms: type fixed to rent, monthly price, room details kept, others dropped; new ads use Guntur as the city', async () => {
    const { agent } = await loginAs(app, 'user');
    const res = await agent.post('/api/v1/marketplace/listings').send(roomRent());
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ listingType: 'rent', priceUnit: 'month', condition: null, location: { area: 'Near campus', city: 'Guntur' } });
    expect(res.body.data.attributes).toEqual({ furnishing: 'furnished', deposit: 5000 });
  });

  it('older town categories are refused for new ads; ads already in them stay valid, editable and listed under the new categories', async () => {
    const { agent, user } = await loginAs(app, 'user');
    const animals = await agent.post('/api/v1/marketplace/listings').send(phoneAd({ category: 'animals', subcategory: 'dogs', title: 'Labrador puppy' }));
    expect(animals.status).toBe(400);
    expect(animals.body.error.message).toMatch(/no longer offered/);
    const oldSub = await agent.post('/api/v1/marketplace/listings').send(phoneAd({ category: 'electronics', subcategory: 'mobile-phones' }));
    expect(oldSub.status).toBe(400);
    // An ad posted before ManaVignan, under Electronics > Mobile Phones.
    const old = await Listing.create({
      ...phoneAd({ title: 'Old Tenali phone ad' }),
      category: 'electronics',
      subcategory: 'mobile-phones',
      sellerId: user._id ?? user.id,
      images: [],
      priceUnit: 'total',
      status: 'active',
      publishedAt: new Date(),
      expiresAt: new Date(Date.now() + 86_400_000),
    });
    const mobiles = (await request(app).get('/api/v1/marketplace/listings?category=mobiles')).body.data;
    expect(mobiles.map((l) => [l.title, l.category, l.displayCategory])).toEqual([['Old Tenali phone ad', 'electronics', 'mobiles']]);
    expect((await request(app).get('/api/v1/marketplace/listings?category=electronics')).body.meta.total).toBe(0);
    // Its seller can still edit it without changing the category.
    expect((await agent.patch(`/api/v1/marketplace/listings/${old._id}`).send({ title: 'Old phone ad, price dropped' })).status).toBe(200);
    // Protected wildlife is still refused in any category.
    const parrot = await agent.post('/api/v1/marketplace/listings').send(phoneAd({ category: 'others', subcategory: 'other-items', title: 'Talking parrot for sale' }));
    expect(parrot.status).toBe(400);
    expect(parrot.body.error.message).toMatch(/parrot/);
  });

  it('weapons, drugs and counterfeits are refused anywhere; only own photos are accepted', async () => {
    const { agent } = await loginAs(app, 'user');
    expect((await agent.post('/api/v1/marketplace/listings').send(phoneAd({ title: 'Air rifle with pellets' }))).status).toBe(400);
    expect((await agent.post('/api/v1/marketplace/listings').send(phoneAd({ title: 'iPhone first copy' }))).status).toBe(400);
    const foreign = await agent.post('/api/v1/marketplace/listings').send(phoneAd({ images: [{ url: 'https://evil.example/x.jpg', publicId: 'x' }] }));
    expect(foreign.status).toBe(400);
    const otherFolder = await agent.post('/api/v1/marketplace/listings').send(phoneAd({ images: [{ ...photo('a'), publicId: 'mana-tenali/businesses/a' }] }));
    expect(otherFolder.status).toBe(400);
  });

  it('any signed-in user can get a listing photo upload signature', async () => {
    const { agent } = await loginAs(app, 'user');
    const res = await agent.post('/api/v1/media/sign').send({ purpose: 'listing_photo' });
    expect(res.status).toBe(200);
    expect(res.body.data.params.folder).toBe('mana-tenali/marketplace');
  });

  it('limits duplicates and posts per day', async () => {
    const { agent } = await loginAs(app, 'user');
    await agent.post('/api/v1/marketplace/listings').send(phoneAd()).expect(201);
    expect((await agent.post('/api/v1/marketplace/listings').send(phoneAd())).status).toBe(409);
    for (let i = 0; i < 4; i += 1) await agent.post('/api/v1/marketplace/listings').send(phoneAd({ title: `Phone number ${i + 2}` })).expect(201);
    expect((await agent.post('/api/v1/marketplace/listings').send(phoneAd({ title: 'Sixth phone today' }))).status).toBe(429);
  });
});

describe('browsing, search and filters', () => {
  it('filters by category, type, price and details; sorts; searches title, description and subcategory names', async () => {
    const { agent: seller } = await loginAs(app, 'user');
    const { agent: seller2 } = await loginAs(app, 'user');
    const { agent: admin } = await loginAs(app, 'admin');
    await postAndApprove(seller, phoneAd(), admin);
    await postAndApprove(seller2, phoneAd({ title: 'Samsung Galaxy M14', description: 'Six months old, 128GB storage, single owner, bill available.', price: 6000, attributes: { brand: 'Samsung' } }), admin);
    await postAndApprove(seller, roomRent(), admin);

    // Rents have their own screen: the general list leaves the room out.
    const all = await request(app).get('/api/v1/marketplace/listings');
    expect(all.body.meta.total).toBe(2);
    const phones = await request(app).get('/api/v1/marketplace/listings?category=mobiles&sort=price_asc');
    expect(phones.body.data.map((l) => l.price)).toEqual([6000, 8500]);
    expect((await request(app).get('/api/v1/marketplace/listings?minPrice=7000&maxPrice=9000&category=mobiles')).body.data).toHaveLength(1);
    expect((await request(app).get('/api/v1/marketplace/listings?category=rooms&listingType=rent')).body.data[0].priceUnit).toBe('month');
    expect((await request(app).get('/api/v1/marketplace/listings?category=rooms&furnishing=furnished')).body.meta.total).toBe(1);
    // Condition groups, negotiable, and a seller's other ads.
    expect((await request(app).get('/api/v1/marketplace/listings?condition=used')).body.meta.total).toBe(2); // 'good' counts as used
    expect((await request(app).get('/api/v1/marketplace/listings?condition=new')).body.meta.total).toBe(0);
    expect((await request(app).get('/api/v1/marketplace/listings?negotiable=true')).body.meta.total).toBe(2);
    expect((await request(app).get('/api/v1/marketplace/listings?negotiable=false')).body.meta.total).toBe(0);
    const detail = (await request(app).get(`/api/v1/marketplace/listings/${phones.body.data[1].id}`)).body.data;
    expect(detail.seller).toMatchObject({ name: expect.any(String) });
    expect(Date.parse(detail.seller.memberSince)).toBeGreaterThan(0);
    const bySeller = await request(app).get(`/api/v1/marketplace/listings?seller=${detail.seller.id}`);
    expect(bySeller.body.data.map((l) => l.title).sort()).toEqual(['PG room for two near the campus', 'Redmi Note 12, 6GB RAM']);
    expect((await request(app).get('/api/v1/marketplace/listings?brand=sams')).body.meta.total).toBe(1);
    expect((await request(app).get('/api/v1/marketplace/listings?q=redmi')).body.data[0].title).toMatch(/Redmi/);
    expect((await request(app).get('/api/v1/marketplace/listings?q=smartphones')).body.meta.total).toBe(2); // subcategory name
    expect((await request(app).get('/api/v1/marketplace/listings?q=charger')).body.meta.total).toBe(1); // description
    expect((await request(app).get('/api/v1/marketplace/listings?minPrice=9&maxPrice=1')).status).toBe(400);
    const page = await request(app).get('/api/v1/marketplace/listings?limit=1');
    expect(page.body.data).toHaveLength(1);
    expect(page.body.meta.totalPages).toBe(2);

    const suggest = await request(app).get('/api/v1/marketplace/suggest?q=sam');
    expect(suggest.body.data.titles).toEqual(['Samsung Galaxy M14']);
    // Subcategory suggestions point to the current categories, never an older one with the same key.
    const cycles = (await request(app).get('/api/v1/marketplace/suggest?q=bicycles')).body.data.subcategories;
    expect(new Set(cycles.map((x) => x.category))).toEqual(new Set(['bicycles'])); // not vehicles/bicycles
    // Home: the two phones (the room is on the Rents screen, never in the marketplace feed).
    const home = await request(app).get('/api/v1/marketplace/home?area=Hostels');
    expect(home.body.data.recent).toHaveLength(2);
    expect(home.body.data.nearby.map((l) => l.location.area)).toEqual(['Hostels', 'Hostels']);
    expect((await request(app).get('/api/v1/marketplace/home?area=Near%20campus')).body.data.nearby).toEqual([]);
    // No area: on and around the campus. Recommended: viewed categories, else the most popular.
    const campus = (await request(app).get('/api/v1/marketplace/home')).body.data;
    expect(campus.nearby).toHaveLength(2);
    expect(campus.recommendedFrom).toBe('popular');
    const viewed = (await request(app).get('/api/v1/marketplace/home?categories=mobiles,unknown')).body.data;
    expect(viewed.recommendedFrom).toBe('viewed');
    expect(viewed.recommended.map((l) => l.category)).toEqual(['mobiles', 'mobiles']);
    const rentsOnly = (await request(app).get('/api/v1/marketplace/home?categories=rooms')).body.data;
    expect(rentsOnly.recommended).toEqual([]);
  });

  it('featured listings show on the home; only live ads can be featured', async () => {
    const { agent: seller } = await loginAs(app, 'user');
    const { agent: admin } = await loginAs(app, 'admin');
    const pending = (await seller.post('/api/v1/marketplace/listings').send(phoneAd({ title: 'Pending phone' }))).body.data.id;
    expect((await admin.patch(`/api/v1/admin/marketplace/${pending}/feature`).send({ featured: true })).status).toBe(409);
    const id = await postAndApprove(seller, phoneAd(), admin);
    await admin.patch(`/api/v1/admin/marketplace/${id}/feature`).send({ featured: true }).expect(200);
    expect((await request(app).get('/api/v1/marketplace/home')).body.data.featured.map((l) => l.id)).toEqual([id]);
  });

  it('expired ads leave the lists and can be renewed by their seller', async () => {
    const { agent: seller } = await loginAs(app, 'user');
    const { agent: admin } = await loginAs(app, 'admin');
    const id = await postAndApprove(seller, phoneAd(), admin);
    expect((await seller.patch(`/api/v1/marketplace/listings/${id}/status`).send({ status: 'renew' })).status).toBe(409); // not yet
    await Listing.updateOne({ _id: id }, { expiresAt: new Date(Date.now() - 1000) });
    expect((await request(app).get('/api/v1/marketplace/listings')).body.meta.total).toBe(0);
    expect((await seller.get('/api/v1/marketplace/mine')).body.data[0].status).toBe('expired');
    await seller.patch(`/api/v1/marketplace/listings/${id}/status`).send({ status: 'renew' }).expect(200);
    expect((await request(app).get('/api/v1/marketplace/listings')).body.meta.total).toBe(1);
  });
});

describe('sellers and buyers', () => {
  it('only the seller edits, closes or deletes; editing a live ad sends it back for review', async () => {
    const { agent: seller } = await loginAs(app, 'user');
    const { agent: other } = await loginAs(app, 'user');
    const { agent: admin } = await loginAs(app, 'admin');
    const id = await postAndApprove(seller, phoneAd(), admin);
    expect((await other.patch(`/api/v1/marketplace/listings/${id}`).send({ price: 1 })).status).toBe(404);
    expect((await other.patch(`/api/v1/marketplace/listings/${id}/status`).send({ status: 'sold' })).status).toBe(404);
    expect((await other.delete(`/api/v1/marketplace/listings/${id}`)).status).toBe(404);

    const edited = await seller.patch(`/api/v1/marketplace/listings/${id}`).send({ price: 8000 });
    expect(edited.body.data).toMatchObject({ status: 'pending', price: 8000 });
    expect((await request(app).get(`/api/v1/marketplace/listings/${id}`)).status).toBe(404);
    await admin.post(`/api/v1/admin/marketplace/${id}/approve`).send({}).expect(200);

    expect((await seller.patch(`/api/v1/marketplace/listings/${id}/status`).send({ status: 'rented' })).status).toBe(400);
    await seller.patch(`/api/v1/marketplace/listings/${id}/status`).send({ status: 'sold' }).expect(200);
    expect((await request(app).get('/api/v1/marketplace/listings')).body.meta.total).toBe(0);
    expect((await request(app).get(`/api/v1/marketplace/listings/${id}`)).body.data.status).toBe('sold'); // a shared link still opens

    await seller.delete(`/api/v1/marketplace/listings/${id}`).expect(200);
    expect((await request(app).get(`/api/v1/marketplace/listings/${id}`)).status).toBe(404);
    expect((await seller.get('/api/v1/marketplace/mine')).body.data).toHaveLength(0);
  });

  it('the phone number is revealed only to signed-in people, and contacts are counted', async () => {
    const { agent: seller } = await loginAs(app, 'user');
    const { agent: admin } = await loginAs(app, 'admin');
    const { agent: buyer } = await loginAs(app, 'user');
    const id = await postAndApprove(seller, phoneAd(), admin);
    expect((await request(app).post(`/api/v1/marketplace/listings/${id}/contact`).send({})).status).toBe(401);
    const res = await buyer.post(`/api/v1/marketplace/listings/${id}/contact`).send({});
    expect(res.body.data).toEqual({ phone: '+91 98765 43210', whatsapp: '9876543210' });
    expect((await seller.get('/api/v1/marketplace/mine')).body.data[0].stats.contacts).toBe(1);
  });

  it('favourites: save and unsave a live ad; the count follows; the Saved list shows its card', async () => {
    const { agent: seller } = await loginAs(app, 'user');
    const { agent: admin } = await loginAs(app, 'admin');
    const { agent: buyer } = await loginAs(app, 'user');
    const id = await postAndApprove(seller, phoneAd(), admin);
    const saved = await buyer.post('/api/v1/favorites').send({ targetType: 'listing', targetId: id });
    expect(saved.status).toBe(201);
    expect((await buyer.get('/api/v1/favorites')).body.data[0].item.title).toMatch(/Redmi/);
    expect((await Listing.findById(id)).favouritesCount).toBe(1);
    await buyer.delete(`/api/v1/favorites/${saved.body.data.id}`).expect(200);
    expect((await Listing.findById(id)).favouritesCount).toBe(0);
  });

  it('reports: buyers report an ad; admins suspend it from the queue and can restore it; the audit log records actions', async () => {
    const { agent: seller } = await loginAs(app, 'user');
    const { agent: admin } = await loginAs(app, 'admin');
    const { agent: buyer } = await loginAs(app, 'user');
    const id = await postAndApprove(seller, phoneAd(), admin);
    const report = await buyer.post('/api/v1/reports').send({ targetType: 'listing', targetId: id, reason: 'suspicious_seller' });
    expect(report.status).toBe(201);
    const queue = await admin.get('/api/v1/admin/reports?targetType=listing');
    expect(queue.body.data[0].target.title).toMatch(/Redmi/);
    await admin.patch(`/api/v1/admin/reports/${report.body.data.id}`).send({ action: 'hide_target', note: 'Scam reports' }).expect(200);
    expect((await Listing.findById(id)).status).toBe('suspended');
    expect((await request(app).get(`/api/v1/marketplace/listings/${id}`)).status).toBe(404);
    expect((await seller.patch(`/api/v1/marketplace/listings/${id}`).send({ price: 1 })).status).toBe(409); // can't undo a suspension

    await admin.post(`/api/v1/admin/moderation/listing/${id}/restore`).send({}).expect(200);
    expect((await Listing.findById(id)).status).toBe('active');
    const audit = await admin.get(`/api/v1/admin/moderation/audit?contentType=listing&contentId=${id}`);
    expect(audit.body.data.map((a) => a.action).sort()).toEqual(['approve', 'archive', 'restore']);

    await admin.delete(`/api/v1/admin/moderation/listing/${id}`).send({ confirm: true }).expect(200);
    expect(await Listing.findById(id)).toBeNull();
  });
});

describe('hostels and rents', () => {
  const hostel = (over = {}) => ({
    title: 'Sri Sai boys hostel near main gate',
    description: 'Clean rooms with meals, Wi-Fi and laundry, ten minutes walk from the campus.',
    category: 'hostels',
    subcategory: 'student-hostels',
    listingType: 'rent',
    price: 6500,
    priceUnit: 'month',
    location: { area: 'Near campus' },
    attributes: { hostelFor: 'boys', sharing: 'shared', food: 'included', ac: 'non_ac', facilities: ['laundry', 'wifi', 'wifi'], availability: 'available', distanceKm: 0.8, postedBy: 'owner' },
    contact: { phone: '9876543210', whatsapp: '9876543210' },
    submit: true,
    ...over,
  });
  const rent = (over = {}) => ({
    title: '2BHK flat for rent in Vadlamudi',
    description: 'Semi furnished two bedroom flat, second floor, water and parking, near the bus stop.',
    category: 'rooms',
    subcategory: 'flats-rent',
    listingType: 'rent',
    price: 9000,
    priceUnit: 'month',
    location: { area: 'Vadlamudi' },
    attributes: { bedrooms: 2, furnishing: 'semi_furnished', deposit: 20000, postedBy: 'broker' },
    contact: { phone: '9876543210' },
    submit: true,
    ...over,
  });

  it('hostels need the hostel details; facilities are checked and kept in a fixed order', async () => {
    const { agent } = await loginAs(app, 'user');
    const missing = await agent.post('/api/v1/marketplace/listings').send(hostel({ attributes: { food: 'included' } }));
    expect(missing.status).toBe(400);
    expect(missing.body.error.details.map((d) => d.field)).toEqual(expect.arrayContaining(['body.attributes.hostelFor', 'body.attributes.sharing', 'body.attributes.availability']));
    const bad = await agent.post('/api/v1/marketplace/listings').send(hostel({ attributes: { ...hostel().attributes, facilities: ['wifi', 'swimming_pool'] } }));
    expect(bad.status).toBe(400);
    const ok = await agent.post('/api/v1/marketplace/listings').send(hostel());
    expect(ok.status).toBe(201);
    expect(ok.body.data.attributes.facilities).toEqual(['wifi', 'laundry']);
    expect(ok.body.data).toMatchObject({ listingType: 'rent', priceUnit: 'month' });
  });

  it('filters hostels and rents on their own screens and keeps them out of the general marketplace', async () => {
    const { agent: seller } = await loginAs(app, 'user');
    const { agent: admin } = await loginAs(app, 'admin');
    await postAndApprove(seller, hostel(), admin);
    await postAndApprove(seller, hostel({ title: 'Lakshmi girls PG with AC rooms', subcategory: 'pg-accommodation', price: 9000, attributes: { hostelFor: 'girls', sharing: 'both', food: 'not_available', ac: 'ac', facilities: ['wifi', 'cctv'], availability: 'few_left', postedBy: 'owner' } }), admin);
    await postAndApprove(seller, rent(), admin);
    await postAndApprove(seller, rent({ title: 'Independent house for rent, 3 BHK', subcategory: 'houses-rent', price: 15000, attributes: { bedrooms: 3, furnishing: 'unfurnished', postedBy: 'owner' } }), admin);
    await postAndApprove(seller, phoneAd(), admin);

    const list = (q) => request(app).get('/api/v1/marketplace/listings').query(q).then((r) => r.body);
    const titles = (body) => body.data.map((l) => l.title).sort();
    // General marketplace and its home: only the phone.
    expect(titles(await list({}))).toEqual(['Redmi Note 12, 6GB RAM']);
    const home = (await request(app).get('/api/v1/marketplace/home')).body.data;
    expect([...home.recent, ...home.nearby, ...home.recommended].every((l) => l.category === 'mobiles')).toBe(true);

    // Hostels: boys / girls, food, AC, single / shared, facilities, rooms available, budget.
    const hostels = await list({ category: 'hostels' });
    expect(hostels.meta.total).toBe(2);
    const sriSai = hostels.data.find((l) => l.title.startsWith('Sri Sai'));
    expect(sriSai.attributes).toMatchObject({ hostelFor: 'boys', facilities: ['wifi', 'laundry'], distanceKm: 0.8 });
    expect(sriSai.hasWhatsapp).toBe(true);
    expect(sriSai.contact).toBeUndefined(); // the number itself only after "Contact owner" (signed in)
    expect(titles(await list({ category: 'hostels', hostelFor: 'girls' }))).toEqual(['Lakshmi girls PG with AC rooms']);
    expect(titles(await list({ category: 'hostels', food: 'true' }))).toEqual(['Sri Sai boys hostel near main gate']);
    expect(titles(await list({ category: 'hostels', ac: 'ac' }))).toEqual(['Lakshmi girls PG with AC rooms']);
    expect((await list({ category: 'hostels', sharing: 'single' })).meta.total).toBe(1); // "both" counts
    expect((await list({ category: 'hostels', sharing: 'shared' })).meta.total).toBe(2);
    expect(titles(await list({ category: 'hostels', facilities: 'wifi,laundry' }))).toEqual(['Sri Sai boys hostel near main gate']);
    expect((await list({ category: 'hostels', available: 'true' })).meta.total).toBe(2); // few left counts
    expect((await list({ category: 'hostels', maxPrice: 7000 })).meta.total).toBe(1);
    expect((await request(app).get('/api/v1/marketplace/listings?category=hostels&facilities=pool')).status).toBe(400);

    // Rents: BHK (3 = three or more), furnishing, house / flat, owner / broker, rent range.
    expect((await list({ category: 'rooms' })).meta.total).toBe(2);
    expect(titles(await list({ category: 'rooms', bhk: 3 }))).toEqual(['Independent house for rent, 3 BHK']);
    expect(titles(await list({ category: 'rooms', bhk: 2 }))).toEqual(['2BHK flat for rent in Vadlamudi']);
    expect(titles(await list({ category: 'rooms', furnishing: 'semi_furnished' }))).toEqual(['2BHK flat for rent in Vadlamudi']);
    expect(titles(await list({ category: 'rooms', subcategory: 'houses-rent' }))).toEqual(['Independent house for rent, 3 BHK']);
    expect(titles(await list({ category: 'rooms', postedBy: 'broker' }))).toEqual(['2BHK flat for rent in Vadlamudi']);
    expect(titles(await list({ category: 'rooms', minPrice: 10000, maxPrice: 20000 }))).toEqual(['Independent house for rent, 3 BHK']);
    // Cards outside hostels and rents carry no details.
    expect((await list({ category: 'mobiles' })).data[0].attributes).toBeUndefined();
  });

  it("Home's Hostels & Rentals row: approved hostels and rentals only, with the owner's name; Full ones leave every list", async () => {
    const { agent: seller, user } = await loginAs(app, 'user');
    const { agent: admin } = await loginAs(app, 'admin');
    const row = () => request(app).get('/api/v1/marketplace/housing').then((r) => r.body.data.items);
    expect(await row()).toEqual([]); // nothing invented when there are no ads

    // Waiting for an admin: not shown.
    const pending = await seller.post('/api/v1/marketplace/listings').send(hostel());
    expect(pending.status).toBe(201);
    expect(await row()).toEqual([]);
    await admin.post(`/api/v1/admin/marketplace/${pending.body.data.id}/approve`).send({});

    // Rentals can say how many rooms are left and what comes with them.
    const flatId = await postAndApprove(seller, rent({ attributes: { bedrooms: 2, furnishing: 'furnished', availability: 'available', facilities: ['wifi', 'parking'], postedBy: 'owner' } }), admin);
    const fullId = await postAndApprove(seller, hostel({ title: 'Full girls hostel', attributes: { ...hostel().attributes, hostelFor: 'girls', availability: 'full' } }), admin);
    await postAndApprove(seller, phoneAd(), admin);

    const items = await row();
    expect(items.map((l) => l.title).sort()).toEqual(['2BHK flat for rent in Vadlamudi', 'Sri Sai boys hostel near main gate']);
    const flat = items.find((l) => l.id === flatId);
    expect(flat.attributes).toMatchObject({ availability: 'available', facilities: ['wifi', 'parking'] });
    expect(flat.owner).toEqual({ name: user.name });
    expect(flat.contact).toBeUndefined();
    expect(flat).not.toHaveProperty('sellerId');

    // Full: out of the lists, still opens from a link, and the owner still has it.
    expect((await request(app).get('/api/v1/marketplace/listings?category=hostels')).body.data.map((l) => l.title)).toEqual(['Sri Sai boys hostel near main gate']);
    expect((await request(app).get(`/api/v1/marketplace/listings/${fullId}`)).status).toBe(200);
    expect((await seller.get('/api/v1/marketplace/mine')).body.data.some((l) => l.id === fullId)).toBe(true);

    // The owner marks it rented: it leaves the row.
    expect((await seller.patch(`/api/v1/marketplace/listings/${flatId}/status`).send({ status: 'rented' })).status).toBe(200);
    expect((await row()).map((l) => l.id)).not.toContain(flatId);
  });

  it("hostels and rentals take a street / landmark and the owner's name; other ads don't", async () => {
    const { agent: seller } = await loginAs(app, 'user');
    const { agent: admin } = await loginAs(app, 'admin');
    const id = await postAndApprove(
      seller,
      hostel({ location: { area: 'Vadlamudi', line: 'Near Vignan main gate, 2nd lane', pincode: '522213' }, contact: { phone: '9876543210', name: 'Ramesh Babu' } }),
      admin,
    );
    const page = (await request(app).get(`/api/v1/marketplace/listings/${id}`)).body.data;
    expect(page.location).toMatchObject({ area: 'Vadlamudi', line: 'Near Vignan main gate, 2nd lane', pincode: '522213' });
    expect(page.ownerName).toBe('Ramesh Babu');
    expect(page.contact).toBeUndefined(); // the numbers stay private
    const row = (await request(app).get('/api/v1/marketplace/housing')).body.data.items;
    expect(row.find((l) => l.id === id).owner).toEqual({ name: 'Ramesh Babu' });
    const card = (await request(app).get('/api/v1/marketplace/listings?category=hostels')).body.data[0];
    expect(card.owner).toEqual({ name: 'Ramesh Babu' });
    expect(card.contact).toBeUndefined();

    const phone = await seller.post('/api/v1/marketplace/listings').send(phoneAd({ location: { area: 'Near campus', line: 'My house, 4th cross' }, contact: { phone: '9876543210', name: 'Ravi' } }));
    expect(phone.status).toBe(201);
    expect(phone.body.data.location.line).toBeNull();
    expect(phone.body.data.ownerName).toBeNull();
  });

  it('older PG / hostel ads show under Hostels, not Rents', async () => {
    const { user } = await loginAs(app, 'user');
    await Listing.create({
      ...rent({ title: 'Old PG ad from Rooms & Rentals' }),
      subcategory: 'pg-hostels',
      attributes: { furnishing: 'furnished' },
      sellerId: user._id ?? user.id,
      images: [],
      status: 'active',
      publishedAt: new Date(),
      expiresAt: new Date(Date.now() + 86_400_000),
    });
    const hostels = (await request(app).get('/api/v1/marketplace/listings?category=hostels')).body.data;
    expect(hostels.map((l) => [l.title, l.displayCategory])).toEqual([['Old PG ad from Rooms & Rentals', 'hostels']]);
    expect((await request(app).get('/api/v1/marketplace/listings?category=rooms')).body.meta.total).toBe(0);
  });
});

describe('Bike & Car Rentals (Bikes & Cars, for rent)', () => {
  const vehicle = (over = {}) => ({
    title: 'Honda Activa 6G for rent',
    description: 'Well kept scooter with helmet, full tank on pickup. Licence needed. Daily or hourly rent.',
    category: 'vehicles',
    subcategory: 'scooters',
    listingType: 'rent',
    price: 400,
    condition: 'good',
    images: [photo('v1')],
    location: { area: 'Hostels' },
    attributes: { brand: 'Honda', model: 'Activa 6G', year: 2022, fuel: 'petrol', rentalAvailability: 'available' },
    contact: { phone: '9876543210' },
    submit: true,
    ...over,
  });

  it('rent ads need availability (not km or owners), are priced per day, and show only in their rental list once approved', async () => {
    const { agent: seller } = await loginAs(app, 'user');
    const { agent: admin } = await loginAs(app, 'admin');

    const noAvailability = await seller.post('/api/v1/marketplace/listings').send(vehicle({ attributes: { brand: 'Honda', year: 2022, fuel: 'petrol' } }));
    expect(noAvailability.status).toBe(400);
    expect(noAvailability.body.error.details.map((d) => d.field)).toContain('body.attributes.rentalAvailability');

    const bikeId = await postAndApprove(seller, vehicle({ attributes: { ...vehicle().attributes, kmDriven: 12000, owners: 1 } }), admin);
    const bike = await Listing.findById(bikeId).lean();
    expect(bike.priceUnit).toBe('day'); // default for vehicle rent
    expect(bike.attributes).toEqual({ brand: 'Honda', model: 'Activa 6G', year: 2022, fuel: 'petrol', rentalAvailability: 'available' }); // km and owners dropped for rent
    const carId = await postAndApprove(seller, vehicle({ title: 'Swift Dzire with driver for rent', subcategory: 'cars', priceUnit: 'month', price: 2500, attributes: { brand: 'Maruti', model: 'Dzire', year: 2021, fuel: 'diesel', rentalAvailability: 'weekends' } }), admin);
    expect((await Listing.findById(carId).lean()).priceUnit).toBe('day'); // per month is not offered for vehicles
    // A bike for sale still needs km driven, and stays out of the rental lists.
    const saleNoKm = await seller.post('/api/v1/marketplace/listings').send(vehicle({ title: 'Splendor for sale', subcategory: 'motorcycles', listingType: 'sale', attributes: { brand: 'Hero', year: 2019, fuel: 'petrol' } }));
    expect(saleNoKm.status).toBe(400);
    expect(saleNoKm.body.error.details.map((d) => d.field)).toContain('body.attributes.kmDriven');
    await postAndApprove(seller, vehicle({ title: 'Hero Splendor Plus for sale', subcategory: 'motorcycles', listingType: 'sale', price: 35000, attributes: { brand: 'Hero', year: 2019, fuel: 'petrol', kmDriven: 30000 } }), admin);

    const titles = async (q) => (await request(app).get(`/api/v1/marketplace/listings?${q}`)).body.data.map((l) => l.title).sort();
    expect(await titles('category=vehicles&listingType=rent&subcategory=scooters')).toEqual(['Honda Activa 6G for rent']); // Bike Rentals
    expect(await titles('category=vehicles&listingType=rent&subcategory=cars')).toEqual(['Swift Dzire with driver for rent']); // Car Rentals
    expect(await titles('category=vehicles&listingType=sale')).toEqual(['Hero Splendor Plus for sale']);
    expect(await titles('category=vehicles')).toEqual(['Hero Splendor Plus for sale']); // Marketplace: for sale only; rentals are on Rentals
    const card = (await request(app).get('/api/v1/marketplace/listings?category=vehicles&listingType=rent&subcategory=cars')).body.data[0];
    expect(card).toMatchObject({ listingType: 'rent', priceUnit: 'day', price: 2500 });

    // The categories tell the form what applies: availability for rent, per day or hour.
    const cats = (await request(app).get('/api/v1/marketplace/categories')).body.data;
    const v = cats.categories.find((c) => c.key === 'vehicles');
    expect(v.priceUnits).toEqual({ rent: ['day', 'hour'] });
    expect(v.attributes.find((a) => a.key === 'rentalAvailability').when).toEqual({ listingTypes: ['rent'] });
  });
});

describe('Rentals (Bikes, Cars) stay separate from the Marketplace', () => {
  const rental = (over = {}) => ({
    title: 'Honda Activa 6G for rent',
    description: 'Well kept scooter with helmet, full tank on pickup. Licence needed. Daily or hourly rent.',
    category: 'vehicles',
    subcategory: 'scooters',
    listingType: 'rent',
    price: 400,
    condition: 'good',
    images: [photo('v1')],
    location: { area: 'Hostels' },
    attributes: { brand: 'Honda', model: 'Activa 6G', year: 2022, fuel: 'petrol', rentalAvailability: 'available' },
    contact: { phone: '9876543210' },
    submit: true,
    ...over,
  });

  it('bike and car rentals show only on their own Rentals list; Marketplace lists, Home rows and suggestions never mix them in', async () => {
    const { agent: seller } = await loginAs(app, 'user');
    const { agent: admin } = await loginAs(app, 'admin');
    const bikeId = await postAndApprove(seller, rental(), admin);
    const carId = await postAndApprove(seller, rental({ title: 'Swift Dzire for rent', subcategory: 'cars', price: 2500, attributes: { brand: 'Maruti', year: 2021, fuel: 'diesel', rentalAvailability: 'weekends' } }), admin);
    const phoneId = await postAndApprove(seller, phoneAd(), admin);
    const usedBikeId = await postAndApprove(seller, rental({ title: 'Hero Splendor Plus for sale', subcategory: 'motorcycles', listingType: 'sale', price: 35000, attributes: { brand: 'Hero', year: 2019, fuel: 'petrol', kmDriven: 30000 } }), admin);

    const ids = async (q) => (await request(app).get(`/api/v1/marketplace/listings${q}`)).body.data.map((l) => l.id).sort();
    // Rentals: Bikes = motorcycles + scooters, Cars = cars; never each other's.
    expect(await ids('?category=vehicles&listingType=rent&subcategory=scooters')).toEqual([bikeId]);
    expect(await ids('?category=vehicles&listingType=rent&subcategory=motorcycles')).toEqual([]);
    expect(await ids('?category=vehicles&listingType=rent&subcategory=cars')).toEqual([carId]);
    // Marketplace: products (and used vehicles for sale), no rentals - browse, search, rent filter, its Home and Recently Listed.
    expect(await ids('')).toEqual([phoneId, usedBikeId].sort());
    expect(await ids('?listingType=rent')).toEqual([]);
    expect(await ids('?q=honda')).toEqual([]);
    const market = (await request(app).get('/api/v1/marketplace/home')).body.data;
    expect(market.recent.map((l) => l.id).sort()).toEqual([phoneId, usedBikeId].sort());
    expect((await request(app).get('/api/v1/marketplace/recent')).body.data.items.map((l) => l.id).sort()).toEqual([phoneId, usedBikeId].sort());
    expect((await request(app).get('/api/v1/marketplace/suggest?q=swift')).body.data.titles).toEqual([]);
    // The same ads still open by their ids, and the seller's own list keeps them.
    expect((await request(app).get(`/api/v1/marketplace/listings/${carId}`)).status).toBe(200);
    expect(await ids(`?seller=${(await Listing.findById(carId)).sellerId}`)).toHaveLength(4);
  });

  it('a rental must be a bike (motorcycle, scooter) or a car; older rentals of other types keep working', async () => {
    const { agent: seller } = await loginAs(app, 'user');
    const other = await seller.post('/api/v1/marketplace/listings').send(rental({ subcategory: 'other-vehicles' }));
    expect(other.status).toBe(400);
    expect(other.body.error.details.map((d) => d.field)).toContain('body.subcategory');
    // A sale of another vehicle type is fine.
    const sale = await seller.post('/api/v1/marketplace/listings').send(rental({ title: 'Old goods auto for sale', subcategory: 'other-vehicles', listingType: 'sale', attributes: { brand: 'Bajaj', year: 2015, fuel: 'diesel', kmDriven: 90000 } }));
    expect(sale.status).toBe(201);
    // An existing rental of another type (posted before this rule) can still be edited without changing its type.
    const old = await Listing.create({ ...rental({ subcategory: 'other-vehicles' }), priceUnit: 'day', sellerId: (await Listing.findById(sale.body.data.id)).sellerId, status: 'draft' });
    expect((await seller.patch(`/api/v1/marketplace/listings/${old._id}`).send({ price: 450 })).status).toBe(200);
  });
});

describe("Home's Recently Listed row (GET /marketplace/recent)", () => {
  const recent = () => request(app).get('/api/v1/marketplace/recent').then((r) => r.body.data.items);

  it('shows only approved, live ads, newest first, in a small card shape; hidden, closed, deleted and expired ads leave it', async () => {
    const { agent: seller } = await loginAs(app, 'user');
    const { agent: buyer } = await loginAs(app, 'user');
    const { agent: admin } = await loginAs(app, 'admin');
    expect(await recent()).toEqual([]); // nothing invented when there are no ads

    // User A posts a phone: not shown while it waits for review, shown once approved.
    const pending = await seller.post('/api/v1/marketplace/listings').send(phoneAd());
    expect(pending.status).toBe(201);
    expect(await recent()).toEqual([]);
    await admin.post(`/api/v1/admin/marketplace/${pending.body.data.id}/approve`).send({}).expect(200);
    const phoneId = pending.body.data.id;
    // User B posts a bicycle; a rejected ad, a draft and a room for rent (own Home row) stay out.
    const bikeId = await postAndApprove(buyer, phoneAd({ title: 'Hercules bicycle, 21 gears', category: 'bicycles', subcategory: 'bicycles', images: [], attributes: {}, condition: 'like_new' }), admin);
    await postAndApprove(seller, roomRent(), admin);
    const rejected = await seller.post('/api/v1/marketplace/listings').send(phoneAd({ title: 'Samsung M31 for sale' }));
    await admin.post(`/api/v1/admin/marketplace/${rejected.body.data.id}/reject`).send({ reason: 'Please add real photos of the phone.' }).expect(200);
    await seller.post('/api/v1/marketplace/listings').send(phoneAd({ title: 'Draft laptop ad', submit: false }));
    await Listing.updateOne({ _id: phoneId }, { publishedAt: new Date(Date.now() - 60_000) });

    const items = await recent();
    expect(items.map((l) => l.id)).toEqual([bikeId, phoneId]); // newest first, no duplicates
    const phone = items[1];
    expect(phone).toEqual({
      id: phoneId,
      title: 'Redmi Note 12, 6GB RAM',
      price: 8500,
      priceUnit: 'total',
      listingType: 'sale',
      condition: 'good',
      image: { url: phoneAd().images[0].url },
      area: 'Hostels',
      postedAt: expect.any(String),
    });
    expect(items[0].image).toBeNull(); // no photo: the app shows a placeholder

    // An admin hides the phone: it leaves the row; restored, it comes back.
    await admin.post(`/api/v1/admin/moderation/listing/${phoneId}/archive`).send({ reason: 'Scam reports' }).expect(200);
    expect((await recent()).map((l) => l.id)).toEqual([bikeId]);
    await admin.post(`/api/v1/admin/moderation/listing/${phoneId}/restore`).send({}).expect(200);
    expect((await recent()).map((l) => l.id)).toEqual([bikeId, phoneId]);

    // Sold, expired or deleted: gone.
    await seller.patch(`/api/v1/marketplace/listings/${phoneId}/status`).send({ status: 'sold' }).expect(200);
    expect((await recent()).map((l) => l.id)).toEqual([bikeId]);
    await Listing.updateOne({ _id: bikeId }, { expiresAt: new Date(Date.now() - 1000) });
    expect(await recent()).toEqual([]);
    await Listing.updateOne({ _id: bikeId }, { expiresAt: new Date(Date.now() + 86_400_000) });
    await buyer.delete(`/api/v1/marketplace/listings/${bikeId}`).expect(200);
    expect(await recent()).toEqual([]);
  });

  it('returns at most the 10 newest ads', async () => {
    const { agent: seller } = await loginAs(app, 'user');
    const { agent: admin } = await loginAs(app, 'admin');
    const id = await postAndApprove(seller, phoneAd(), admin);
    const base = await Listing.findById(id).lean();
    const now = Date.now();
    await Listing.insertMany(
      Array.from({ length: 11 }, (_, i) => {
        const { _id, ...rest } = base;
        return { ...rest, title: `Used phone number ${i + 1}`, publishedAt: new Date(now + (i + 1) * 1000) };
      }),
    );
    const items = await recent();
    expect(items).toHaveLength(10);
    expect(items[0].title).toBe('Used phone number 11');
    expect(items.map((l) => l.id)).not.toContain(id); // the oldest of the 12 is left out
  });
});
