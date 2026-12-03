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
  category: 'electronics',
  subcategory: 'mobile-phones',
  listingType: 'sale',
  price: 8500,
  negotiable: true,
  condition: 'good',
  images: [photo('p1'), photo('p2')],
  location: { area: 'Kothapeta' },
  attributes: { brand: 'Redmi', model: 'Note 12' },
  contact: { phone: '+91 98765 43210', whatsapp: '9876543210' },
  submit: true,
  ...over,
});

const houseRent = (over = {}) => ({
  title: '2BHK house for rent near Bose Road',
  description: 'Ground floor independent house, 24 hour water, two wheeler parking.',
  category: 'properties',
  subcategory: 'houses-rent',
  listingType: 'sale', // the subcategory fixes it to rent
  price: 9000,
  priceUnit: 'total',
  location: { area: 'Bose Road' },
  attributes: { bedrooms: 2, bathrooms: 2, builtUpArea: 950, furnishing: 'semi_furnished', parking: 'two_wheeler', deposit: 30000, breed: 'ignored' },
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
  it('lists the nine categories with subcategories, types, fields and declarations', async () => {
    const res = await request(app).get('/api/v1/marketplace/categories');
    expect(res.status).toBe(200);
    const keys = res.body.data.categories.map((c) => c.key);
    expect(keys).toEqual(['electronics', 'properties', 'animals', 'vehicles', 'furniture', 'agriculture', 'fashion', 'services', 'others']);
    const props = res.body.data.categories.find((c) => c.key === 'properties');
    expect(props.subcategories.find((s) => s.key === 'houses-rent').listingType).toBe('rent');
    expect(res.body.data.declarations.animals.en).toMatch(/not a wild or protected animal/);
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
    const wrongSub = await agent.post('/api/v1/marketplace/listings').send(phoneAd({ subcategory: 'cows' }));
    expect(wrongSub.status).toBe(400);
    expect((await agent.post('/api/v1/marketplace/listings').send(phoneAd({ status: 'active' }))).status).toBe(400);
    expect((await agent.post('/api/v1/marketplace/listings').send(phoneAd({ featured: true }))).status).toBe(400);
    expect((await agent.post('/api/v1/marketplace/listings').send(phoneAd({ listingType: 'service' }))).status).toBe(400);
  });

  it('house rent: type fixed to rent, monthly price, property details kept, others dropped', async () => {
    const { agent } = await loginAs(app, 'user');
    const res = await agent.post('/api/v1/marketplace/listings').send(houseRent());
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ listingType: 'rent', priceUnit: 'month', condition: null });
    expect(res.body.data.attributes).toEqual({ bedrooms: 2, bathrooms: 2, builtUpArea: 950, furnishing: 'semi_furnished', parking: 'two_wheeler', deposit: 30000 });
    const noBedrooms = await agent.post('/api/v1/marketplace/listings').send(houseRent({ title: 'Another house', attributes: { bathrooms: 1 } }));
    expect(noBedrooms.status).toBe(400);
    expect(noBedrooms.body.error.details[0].field).toBe('body.attributes.bedrooms');
  });

  it('animals need the welfare statement; puppies under 8 weeks and protected wildlife are refused', async () => {
    const { agent } = await loginAs(app, 'user');
    const puppy = {
      title: 'Labrador puppy',
      description: 'Healthy Labrador puppy, dewormed, playful and friendly with kids.',
      category: 'animals',
      subcategory: 'dogs',
      listingType: 'sale',
      price: 12000,
      location: { area: 'Ithanagar' },
      attributes: { breed: 'Labrador', ageMonths: 3, gender: 'male', health: 'Dewormed, active', vaccination: 'First vaccine done' },
      contact: { phone: '9876543210' },
      submit: true,
    };
    expect((await agent.post('/api/v1/marketplace/listings').send(puppy)).status).toBe(400); // no declaration
    const young = await agent.post('/api/v1/marketplace/listings').send({ ...puppy, declaration: true, attributes: { ...puppy.attributes, ageMonths: 1 } });
    expect(young.status).toBe(400);
    expect(young.body.error.details[0].field).toBe('body.attributes.ageMonths');
    const noVaccine = await agent.post('/api/v1/marketplace/listings').send({ ...puppy, declaration: true, attributes: { ...puppy.attributes, vaccination: '' } });
    expect(noVaccine.status).toBe(400);
    expect((await agent.post('/api/v1/marketplace/listings').send({ ...puppy, declaration: true })).status).toBe(201);

    const parrot = await agent.post('/api/v1/marketplace/listings').send({
      ...puppy,
      title: 'Talking parrot for sale',
      subcategory: 'other-pets',
      declaration: true,
      attributes: { ageMonths: 12, gender: 'male', health: 'Healthy' },
    });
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
    await postAndApprove(seller, houseRent(), admin);

    const all = await request(app).get('/api/v1/marketplace/listings');
    expect(all.body.meta.total).toBe(3);
    const phones = await request(app).get('/api/v1/marketplace/listings?category=electronics&sort=price_asc');
    expect(phones.body.data.map((l) => l.price)).toEqual([6000, 8500]);
    expect((await request(app).get('/api/v1/marketplace/listings?minPrice=7000&maxPrice=9000&category=electronics')).body.data).toHaveLength(1);
    expect((await request(app).get('/api/v1/marketplace/listings?listingType=rent')).body.data[0].priceUnit).toBe('month');
    expect((await request(app).get('/api/v1/marketplace/listings?bedrooms=2&furnishing=semi_furnished')).body.meta.total).toBe(1);
    expect((await request(app).get('/api/v1/marketplace/listings?brand=sams')).body.meta.total).toBe(1);
    expect((await request(app).get('/api/v1/marketplace/listings?q=redmi')).body.data[0].title).toMatch(/Redmi/);
    expect((await request(app).get('/api/v1/marketplace/listings?q=mobile phones')).body.meta.total).toBe(2); // subcategory name
    expect((await request(app).get('/api/v1/marketplace/listings?q=charger')).body.meta.total).toBe(1); // description
    expect((await request(app).get('/api/v1/marketplace/listings?minPrice=9&maxPrice=1')).status).toBe(400);
    const page = await request(app).get('/api/v1/marketplace/listings?limit=2');
    expect(page.body.data).toHaveLength(2);
    expect(page.body.meta.totalPages).toBe(2);

    const suggest = await request(app).get('/api/v1/marketplace/suggest?q=sam');
    expect(suggest.body.data.titles).toEqual(['Samsung Galaxy M14']);
    const home = await request(app).get('/api/v1/marketplace/home?area=Bose%20Road');
    expect(home.body.data.recent).toHaveLength(3);
    expect(home.body.data.nearby.map((l) => l.location.area)).toEqual(['Bose Road']);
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
