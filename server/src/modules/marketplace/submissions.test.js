import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { buildTestApp, connectTestDb, disconnectTestDb, clearTestDb } from '../../tests/helpers.js';
import { loginAs } from '../../tests/factories.js';
import { Listing } from './marketplace.model.js';
import { Notification } from '../notifications/notifications.model.js';

let app;
beforeAll(async () => {
  await connectTestDb();
  app = buildTestApp();
});
afterAll(disconnectTestDb);
beforeEach(clearTestDb);

const photo = (id) => ({ url: `https://res.cloudinary.com/test-cloud/image/upload/v1/mana-tenali/marketplace/${id}.jpg`, publicId: `mana-tenali/marketplace/${id}` });
const base = { location: { area: 'Hostels' }, contact: { phone: '9876543210' }, submit: true };

/** One ad per posting place (the four submission modules). */
const ADS = {
  product: {
    ...base,
    title: 'Redmi Note 12, 6GB RAM',
    description: 'Used for one year, no scratches, with box and charger. Battery is good.',
    category: 'mobiles',
    subcategory: 'smartphones',
    listingType: 'sale',
    price: 8500,
    condition: 'good',
    images: [photo('p1')],
    attributes: { brand: 'Redmi' },
  },
  'bike-rental': {
    ...base,
    title: 'Honda Activa for daily rent',
    description: 'Well maintained scooter, helmet included, pick up near the main gate.',
    category: 'vehicles',
    subcategory: 'scooters',
    listingType: 'rent',
    price: 300,
    priceUnit: 'day',
    condition: 'good',
    attributes: { brand: 'Honda', year: 2021, fuel: 'petrol', rentalAvailability: 'available' },
  },
  'car-rental': {
    ...base,
    title: 'Swift Dzire self drive rent',
    description: 'Clean car for weekend trips, fuel not included, licence needed.',
    category: 'vehicles',
    subcategory: 'cars',
    listingType: 'rent',
    price: 2000,
    priceUnit: 'day',
    condition: 'good',
    attributes: { brand: 'Maruti', year: 2019, fuel: 'petrol', rentalAvailability: 'available' },
  },
  house: {
    ...base,
    title: 'PG room for two near the campus',
    description: 'Shared room with attached bathroom, Wi-Fi and meals, five minutes from the main gate.',
    category: 'rooms',
    subcategory: 'single-rooms',
    listingType: 'rent',
    price: 4000,
    attributes: { furnishing: 'furnished' },
  },
};

async function post(agent, body) {
  const res = await agent.post('/api/v1/marketplace/listings').send(body);
  if (res.status !== 201) throw new Error(`post failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.data;
}

describe('submission received', () => {
  it('returns the saved id and the real status, and notifies the seller once', async () => {
    const { agent, user } = await loginAs(app);
    const created = await post(agent, ADS.product);
    expect(created.id).toMatch(/^[a-f\d]{24}$/);
    expect(created.status).toBe('pending');
    expect(created.submissionStatus).toBe('UNDER_REVIEW');
    const stored = await Listing.findById(created.id).lean();
    expect(stored.status).toBe('pending');
    expect(stored.statusChangedAt).toBeInstanceOf(Date);
    const notes = await Notification.find({ userId: user._id }).lean();
    expect(notes.map((n) => n.type)).toEqual(['submission_received']);
    expect(notes[0].category).toBe('product');
  });

  it('a draft is not a submission: no "received" notification', async () => {
    const { agent, user } = await loginAs(app);
    const created = await post(agent, { ...ADS.product, submit: false });
    expect(created.submissionStatus).toBe('DRAFT');
    expect(await Notification.countDocuments({ userId: user._id })).toBe(0);
  });

  it('a failed submission saves nothing and notifies nothing', async () => {
    const { agent, user } = await loginAs(app);
    const res = await agent.post('/api/v1/marketplace/listings').send({ ...ADS.product, price: undefined });
    expect(res.status).toBe(400);
    expect(await Listing.countDocuments({})).toBe(0);
    expect(await Notification.countDocuments({ userId: user._id })).toBe(0);
  });

  it('a repeated submission with the same title is refused (409), so a double tap makes one ad', async () => {
    const { agent } = await loginAs(app);
    await post(agent, ADS.product);
    const again = await agent.post('/api/v1/marketplace/listings').send(ADS.product);
    expect(again.status).toBe(409);
    expect(await Listing.countDocuments({})).toBe(1);
  });
});

describe('My Submissions', () => {
  it('lists every posting place with its category, and counts come from the data', async () => {
    const { agent } = await loginAs(app);
    const { agent: admin } = await loginAs(app, 'admin');
    const ids = {};
    for (const [k, body] of Object.entries(ADS)) ids[k] = (await post(agent, body)).id;
    const hostel = await post(agent, {
      ...base,
      title: 'Sri Sai boys hostel',
      description: 'Boys hostel with food, Wi-Fi and laundry, walking distance from campus.',
      category: 'hostels',
      subcategory: Object.keys(await subcategoriesOf('hostels'))[0],
      listingType: 'rent',
      price: 5000,
      attributes: await requiredHostelAttributes(),
    });
    ids.hostel = hostel.id;

    expect((await admin.post(`/api/v1/admin/marketplace/${ids.product}/approve`).send({})).status).toBe(200);
    expect((await admin.post(`/api/v1/admin/marketplace/${ids['bike-rental']}/reject`).send({ reason: 'Photos are missing' })).status).toBe(200);
    expect((await admin.post(`/api/v1/admin/marketplace/${ids.house}/request-changes`).send({ note: 'Add the monthly deposit' })).status).toBe(200);

    const res = await agent.get('/api/v1/marketplace/submissions');
    expect(res.status).toBe(200);
    const byId = Object.fromEntries(res.body.data.map((x) => [x.id, x]));
    expect(byId[ids.product]).toMatchObject({ category: 'product', status: 'PUBLISHED', approved: true, published: true, adminFeedback: null });
    expect(byId[ids.product].image.url).toContain('p1');
    expect(byId[ids['bike-rental']]).toMatchObject({ category: 'bike-rental', status: 'REJECTED', published: false, adminFeedback: 'Photos are missing' });
    expect(byId[ids['car-rental']]).toMatchObject({ category: 'car-rental', status: 'UNDER_REVIEW', approved: false, published: false, image: null });
    expect(byId[ids.house]).toMatchObject({ category: 'house', status: 'CHANGES_REQUESTED', adminFeedback: 'Add the monthly deposit' });
    expect(byId[ids.hostel]).toMatchObject({ category: 'hostel', status: 'UNDER_REVIEW' });
    expect(res.body.meta.summary).toEqual({ total: 5, underReview: 2, approved: 1, rejected: 1, changesRequested: 1, drafts: 0, takenDown: 0 });

    const filtered = await agent.get('/api/v1/marketplace/submissions?filter=under_review');
    expect(filtered.body.data.map((x) => x.id).sort()).toEqual([ids['car-rental'], ids.hostel].sort());
    expect(filtered.body.meta.summary.total).toBe(5); // counts don't depend on the tab
    // Posting-place filters (Bikes, Cars, Marketplace products, Rooms / Houses, Hostels), alone and with a status.
    for (const k of ['product', 'bike-rental', 'car-rental', 'house', 'hostel']) {
      const one = await agent.get(`/api/v1/marketplace/submissions?category=${k}`);
      expect(one.body.data.map((x) => x.id)).toEqual([ids[k]]);
    }
    expect((await agent.get('/api/v1/marketplace/submissions?category=car-rental&filter=rejected')).body.data).toEqual([]);
    expect((await agent.get('/api/v1/marketplace/submissions?category=bike-rental&filter=rejected')).body.data.map((x) => x.id)).toEqual([ids['bike-rental']]);
    expect((await agent.get('/api/v1/marketplace/submissions?category=boats')).status).toBe(400);
    const page = await agent.get('/api/v1/marketplace/submissions?limit=2&page=3');
    expect(page.body.data).toHaveLength(1);
    expect(page.body.meta).toMatchObject({ page: 3, total: 5, totalPages: 3 });

    // Never an admin's identity.
    expect(JSON.stringify(res.body)).not.toMatch(/reviewedBy|sellerId/);
  });

  it('shows only my own submissions; another person gets 404 for my id, and no user id can be passed', async () => {
    const { agent: me } = await loginAs(app);
    const { agent: other, user: otherUser } = await loginAs(app);
    const mine = await post(me, ADS.product);
    await post(other, ADS['car-rental']);
    const list = await me.get('/api/v1/marketplace/submissions');
    expect(list.body.data.map((x) => x.id)).toEqual([mine.id]);
    expect((await other.get(`/api/v1/marketplace/submissions/${mine.id}`)).status).toBe(404);
    expect((await me.get(`/api/v1/marketplace/submissions/${mine.id}`)).body.data.status).toBe('UNDER_REVIEW');
    expect((await me.get(`/api/v1/marketplace/submissions?sellerId=${otherUser._id}`)).status).toBe(400);
    expect((await me.get('/api/v1/marketplace/submissions/not-an-id')).status).toBe(400);
    expect((await request(app).get('/api/v1/marketplace/submissions')).status).toBe(401);
  });

  it('deleted ads leave the list; expired, closed and taken-down ones keep their real status', async () => {
    const { agent } = await loginAs(app);
    const { agent: admin } = await loginAs(app, 'admin');
    const a = await post(agent, ADS.product);
    const b = await post(agent, ADS['car-rental']);
    const c = await post(agent, ADS.house);
    const d = await post(agent, ADS['bike-rental']);
    for (const x of [a, b, c]) await admin.post(`/api/v1/admin/marketplace/${x.id}/approve`).send({});
    await Listing.updateOne({ _id: a.id }, { expiresAt: new Date(Date.now() - 1000) });
    expect((await agent.patch(`/api/v1/marketplace/listings/${b.id}/status`).send({ status: 'rented' })).status).toBe(200);
    expect((await admin.post(`/api/v1/admin/moderation/listing/${c.id}/archive`).send({ reason: 'Reported' })).status).toBe(200);
    await agent.delete(`/api/v1/marketplace/listings/${d.id}`);
    const res = await agent.get('/api/v1/marketplace/submissions');
    const st = Object.fromEntries(res.body.data.map((x) => [x.id, x.status]));
    expect(st).toEqual({ [a.id]: 'EXPIRED', [b.id]: 'CLOSED', [c.id]: 'TAKEN_DOWN' });
    expect(res.body.meta.summary).toMatchObject({ total: 3, approved: 2, takenDown: 1 });
  });
});

describe('admin review', () => {
  it('request changes -> edit and resubmit -> approve: every step stored, timed and notified once', async () => {
    const { agent, user } = await loginAs(app);
    const { agent: admin } = await loginAs(app, 'admin');
    const ad = await post(agent, ADS.house);
    const t0 = (await Listing.findById(ad.id).lean()).statusChangedAt;

    expect((await admin.post(`/api/v1/admin/marketplace/${ad.id}/request-changes`).send({ note: 'no' })).status).toBe(400);
    expect((await admin.post(`/api/v1/admin/marketplace/${ad.id}/request-changes`).send({ note: 'Add a photo of the room' })).status).toBe(200);
    let stored = await Listing.findById(ad.id).lean();
    expect(stored).toMatchObject({ status: 'changes_requested', reviewNote: 'Add a photo of the room' });
    expect(stored.reviewedAt).toBeInstanceOf(Date);
    expect(stored.statusChangedAt.getTime()).toBeGreaterThanOrEqual(t0.getTime());
    // Not pending any more: approve / reject / request again are refused.
    expect((await admin.post(`/api/v1/admin/marketplace/${ad.id}/approve`).send({})).status).toBe(409);
    expect((await admin.get('/api/v1/admin/marketplace?status=changes_requested')).body.data.map((x) => x.id)).toEqual([ad.id]);
    expect((await admin.get('/api/v1/admin/marketplace/counts')).body.data.changesRequested).toBe(1);

    // The seller reads the note, edits and sends it again.
    expect((await agent.get(`/api/v1/marketplace/listings/${ad.id}`)).body.data.reviewNote).toBe('Add a photo of the room');
    const edited = await agent.patch(`/api/v1/marketplace/listings/${ad.id}`).send({ images: [photo('room')], submit: true });
    expect(edited.status).toBe(200);
    expect(edited.body.data).toMatchObject({ status: 'pending', reviewNote: null, submissionStatus: 'UNDER_REVIEW' });

    expect((await admin.post(`/api/v1/admin/marketplace/${ad.id}/approve`).send({})).status).toBe(200);
    stored = await Listing.findById(ad.id).lean();
    expect(stored.reviewNote).toBeUndefined();
    const types = (await Notification.find({ userId: user._id }).sort({ _id: 1 }).lean()).map((n) => n.type);
    expect(types).toEqual(['submission_received', 'submission_changes_requested', 'submission_received', 'submission_approved']);
  });

  it('a seller can resubmit from changes requested without editing', async () => {
    const { agent } = await loginAs(app);
    const { agent: admin } = await loginAs(app, 'admin');
    const ad = await post(agent, ADS.product);
    await admin.post(`/api/v1/admin/marketplace/${ad.id}/request-changes`).send({ note: 'Lower the price please' });
    const res = await agent.patch(`/api/v1/marketplace/listings/${ad.id}/status`).send({ status: 'submit' });
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('pending');
  });

  it('regular users cannot approve, reject or request changes, even on their own ad', async () => {
    const { agent } = await loginAs(app);
    const ad = await post(agent, ADS.product);
    for (const [path, body] of [['approve', {}], ['reject', { reason: 'Myself rejecting' }], ['request-changes', { note: 'Myself asking' }]]) {
      expect((await agent.post(`/api/v1/admin/marketplace/${ad.id}/${path}`).send(body)).status).toBe(403);
    }
    // Status values sent by the seller are refused.
    expect((await agent.patch(`/api/v1/marketplace/listings/${ad.id}/status`).send({ status: 'active' })).status).toBe(400);
    expect((await agent.patch(`/api/v1/marketplace/listings/${ad.id}`).send({ status: 'active' })).status).toBe(400);
    expect((await Listing.findById(ad.id).lean()).status).toBe('pending');
  });

  it('two admins deciding at once: exactly one decision wins, the other gets 409', async () => {
    const { agent } = await loginAs(app);
    const { agent: a1 } = await loginAs(app, 'admin');
    const { agent: a2 } = await loginAs(app, 'admin');
    const ad = await post(agent, ADS.product);
    const [r1, r2] = await Promise.all([
      a1.post(`/api/v1/admin/marketplace/${ad.id}/approve`).send({}),
      a2.post(`/api/v1/admin/marketplace/${ad.id}/reject`).send({ reason: 'Not allowed here' }),
    ]);
    expect([r1.status, r2.status].sort()).toEqual([200, 409]);
    const stored = await Listing.findById(ad.id).lean();
    expect(stored.status).toBe(r1.status === 200 ? 'active' : 'rejected');
    const decisions = await Notification.countDocuments({ type: { $in: ['submission_approved', 'submission_rejected'] } });
    expect(decisions).toBe(1);
  });

  it('takedown and restore notify the seller; a permanent delete removes the notifications', async () => {
    const { agent, user } = await loginAs(app);
    const { agent: admin } = await loginAs(app, 'admin');
    const ad = await post(agent, ADS.product);
    await admin.post(`/api/v1/admin/marketplace/${ad.id}/approve`).send({});
    expect((await admin.post(`/api/v1/admin/moderation/listing/${ad.id}/archive`).send({ reason: 'Reported' })).status).toBe(200);
    expect((await admin.post(`/api/v1/admin/moderation/listing/${ad.id}/restore`).send({})).status).toBe(200);
    const types = (await Notification.find({ userId: user._id }).sort({ _id: 1 }).lean()).map((n) => n.type);
    expect(types).toEqual(['submission_received', 'submission_approved', 'submission_suspended', 'submission_restored']);
    expect((await admin.delete(`/api/v1/admin/moderation/listing/${ad.id}`).send({ confirm: true })).status).toBe(200);
    expect(await Notification.countDocuments({ listingId: ad.id })).toBe(0);
  });
});

describe('notifications API', () => {
  it('lists my notifications with an unread count, marks read; never someone else’s', async () => {
    const { agent } = await loginAs(app);
    const { agent: other } = await loginAs(app);
    const { agent: admin } = await loginAs(app, 'admin');
    const ad = await post(agent, ADS.product);
    await admin.post(`/api/v1/admin/marketplace/${ad.id}/approve`).send({});

    const list = await agent.get('/api/v1/notifications');
    expect(list.status).toBe(200);
    expect(list.body.data.map((n) => n.type)).toEqual(['submission_approved', 'submission_received']);
    expect(list.body.data[0]).toMatchObject({ listingId: ad.id, title: ADS.product.title, category: 'product', read: false });
    expect(list.body.meta.unread).toBe(2);
    expect((await other.get('/api/v1/notifications')).body.data).toEqual([]);

    const first = list.body.data[0].id;
    expect((await other.post(`/api/v1/notifications/${first}/read`).send({})).status).toBe(404);
    expect((await agent.post(`/api/v1/notifications/${first}/read`).send({})).body.data.read).toBe(true);
    expect((await agent.get('/api/v1/notifications/unread-count')).body.data.unread).toBe(1);
    expect((await agent.post('/api/v1/notifications/read-all').send({})).body.data.updated).toBe(1);
    expect((await agent.get('/api/v1/notifications/unread-count')).body.data.unread).toBe(0);
    expect((await request(app).get('/api/v1/notifications')).status).toBe(401);
  });
});

/* helpers that read the category config, so the test follows it */
async function subcategoriesOf(key) {
  const res = await request(app).get('/api/v1/marketplace/categories');
  const cat = res.body.data.categories.find((c) => c.key === key);
  return Object.fromEntries(cat.subcategories.filter((s) => !s.legacy).map((s) => [s.key, s]));
}
async function requiredHostelAttributes() {
  const res = await request(app).get('/api/v1/marketplace/categories');
  const cat = res.body.data.categories.find((c) => c.key === 'hostels');
  const out = {};
  for (const key of cat.required) {
    const f = cat.attributes.find((a) => a.key === key);
    out[key] = f.type === 'enum' ? f.options[0] : f.type === 'multi' ? [f.options[0]] : f.type === 'text' ? 'Yes' : f.min ?? 1;
  }
  return out;
}
