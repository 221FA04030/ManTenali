import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { buildTestApp, connectTestDb, disconnectTestDb, clearTestDb, TEST_ORIGIN } from '../../tests/helpers.js';
import { loginAs, createCategory, createBusiness } from '../../tests/factories.js';
import { Business } from './businesses.model.js';
import { User } from '../users/users.model.js';
import { assertPublished, getPublishedIds, migrateCategoryReferences, SUBMISSION_LIMITS } from './businesses.service.js';
import { findDuplicateGroups, backfillKeys } from '../../scripts/duplicateListings.js';

let app;
let food;
let tiffin;
let shopping;
beforeAll(async () => {
  await connectTestDb();
  app = buildTestApp();
});
afterAll(disconnectTestDb);
beforeEach(async () => {
  await clearTestDb();
  food = await createCategory({ slug: 'events-entertainment', name: { en: 'Events & Entertainment' } });
  tiffin = await createCategory({ slug: 'tiffin-centres', name: { en: 'Tiffin Centres' }, parentId: food._id });
  shopping = await createCategory({ slug: 'professional-services', name: { en: 'Professional Services' } });
});

const photo = (id = 'p1') => ({
  url: `https://res.cloudinary.com/test-cloud/image/upload/v1/mana-tenali/businesses/${id}.jpg`,
  publicId: `mana-tenali/businesses/${id}`,
});

const submission = (overrides = {}) => ({
  name: 'Lakshmi Tiffins',
  categoryId: String(food._id),
  subcategoryId: String(tiffin._id),
  description: 'Idli, dosa and pesarattu',
  address: { line: 'Near Clock Tower', area: 'Bose Road', pincode: '522201' },
  location: { lat: 16.2401, lng: 80.6452 },
  contact: { phone: '+91 98765 43210' },
  openingHours: [{ day: 1, open: '06:30', close: '11:00' }],
  photos: [photo()],
  submit: true,
  ...overrides,
});

async function submitAs(role = 'user', overrides = {}, session = null) {
  session = session ?? (await loginAs(app, role));
  const res = await session.agent.post('/api/v1/businesses/submissions').send(submission(overrides));
  if (res.status !== 201) throw new Error(`submission failed in test: ${res.status} ${JSON.stringify(res.body)}`);
  return { ...session, res, id: res.body.data?.id, slug: res.body.data?.slug };
}

describe('user submission and ownership', () => {
  it('a submitted service goes live at once: no admin approval; the submitter becomes its owner', async () => {
    const { res, user, slug } = await submitAs('user');
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({
      name: 'Lakshmi Tiffins',
      status: 'published',
      canManage: true,
      kind: 'service', // the default kind for a self-submitted listing
      category: { slug: 'events-entertainment' },
      subcategory: { slug: 'tiffin-centres' },
      rejectionReason: null,
    });
    const stored = await Business.findById(res.body.data.id).lean();
    expect(String(stored.ownerId)).toBe(String(user._id));
    expect(String(stored.createdBy)).toBe(String(user._id));
    expect(stored.submittedAt).toBeTruthy();
    expect(stored.reviewedBy).toBeUndefined();
    expect(stored.isVerified).toBe(false);
    expect((await User.findById(user._id).lean()).role).toBe('owner');
    // visible to everyone straight away, in the list and the subcategory filter
    expect((await request(app).get(`/api/v1/businesses/${slug}`)).status).toBe(200);
    const list = await request(app).get('/api/v1/businesses').query({ subcategoryId: String(tiffin._id) });
    expect(list.body.data.map((b) => b.name)).toEqual(['Lakshmi Tiffins']);
    // and nothing waits in the admin queue
    const admin = await loginAs(app, 'admin');
    expect((await admin.agent.get('/api/v1/admin/submissions')).body.data).toEqual([]);
  });

  it('saves a draft when submit is not set', async () => {
    const { res } = await submitAs('user', { submit: undefined });
    expect(res.body.data.status).toBe('draft');
    expect((await Business.findById(res.body.data.id).lean()).submittedAt).toBeUndefined();
  });

  it('rejects client-supplied owner, status, review or verification fields', async () => {
    const { agent } = await loginAs(app, 'user');
    for (const extra of [{ status: 'published' }, { ownerId: '64b000000000000000000000' }, { isVerified: true }, { reviewedBy: 'x' }, { role: 'admin' }]) {
      const res = await agent.post('/api/v1/businesses/submissions').send(submission(extra));
      expect(res.status).toBe(400);
    }
    expect(await Business.countDocuments()).toBe(0);
  });

  it('validates required fields, phone, photos and the category/subcategory pair', async () => {
    const { agent } = await loginAs(app, 'user');
    const noPhone = await agent.post('/api/v1/businesses/submissions').send(submission({ contact: {} }));
    expect(noPhone.status).toBe(400);
    const badPhone = await agent.post('/api/v1/businesses/submissions').send(submission({ contact: { phone: 'call me' } }));
    expect(badPhone.status).toBe(400);
    const mismatch = await agent
      .post('/api/v1/businesses/submissions')
      .send(submission({ categoryId: String(shopping._id), subcategoryId: String(tiffin._id) }));
    expect(mismatch.status).toBe(400);
    expect(mismatch.body.error.details.map((d) => d.field)).toContain('body.subcategoryId');
    const mainAsSub = await agent
      .post('/api/v1/businesses/submissions')
      .send(submission({ categoryId: String(food._id), subcategoryId: String(food._id) }));
    expect(mainAsSub.status).toBe(400);
    const foreignPhoto = await agent
      .post('/api/v1/businesses/submissions')
      .send(submission({ photos: [{ url: 'https://evil.example/a.jpg', publicId: 'mana-tenali/businesses/a' }] }));
    expect(foreignPhoto.status).toBe(400);
    const badId = await agent.post('/api/v1/businesses/submissions').send(submission({ categoryId: 'nope' }));
    expect(badId.status).toBe(400);
    expect(await Business.countDocuments()).toBe(0);
  });

  it('requires sign-in', async () => {
    const res = await request(app).post('/api/v1/businesses/submissions').set('Origin', TEST_ORIGIN).send(submission());
    expect(res.status).toBe(401);
  });

  it('blocks duplicates: same owner + name + subcategory, or same name + area + phone by anyone', async () => {
    const first = await submitAs('user');
    // same person, same name (spacing/case/punctuation ignored), same subcategory, even another area
    const again = await first.agent
      .post('/api/v1/businesses/submissions')
      .send(submission({ name: '  lakshmi   TIFFINS! ', address: { line: 'Main St', area: 'Kothapeta' }, contact: { phone: '9000000001' } }));
    expect(again.status).toBe(409);
    expect(again.body.error.message).toBe('You have already listed this service.');
    expect(again.body.error.details[0]).toMatchObject({ duplicate: 'owner', existing: { id: first.id, slug: first.slug, status: 'published' } });

    // someone else, same name, same area, same phone (any formatting): the same place
    const other = await loginAs(app, 'user');
    const copy = await other.agent.post('/api/v1/businesses/submissions').send(submission({ contact: { phone: '098765-43210' } }));
    expect(copy.status).toBe(409);
    expect(copy.body.error.details[0]).toMatchObject({ duplicate: 'place', existing: { slug: first.slug } });

    // someone else offering the same kind of service is NOT a duplicate:
    // a different number, or a different name
    expect((await other.agent.post('/api/v1/businesses/submissions').send(submission({ contact: { phone: '9123456780' } }))).status).toBe(201);
    expect((await other.agent.post('/api/v1/businesses/submissions').send(submission({ name: 'Sai Tiffins', contact: { phone: '9123456781' } }))).status).toBe(201);
    expect(await Business.countDocuments()).toBe(3);
  });

  it('a repeated submit (double click, network retry) returns the saved listing instead of a second one', async () => {
    const { agent } = await loginAs(app, 'user');
    const key = 'form-7f3c2a9e-1b4d';
    const first = await agent.post('/api/v1/businesses/submissions').send(submission({ submissionKey: key }));
    expect(first.status).toBe(201);
    const retry = await agent.post('/api/v1/businesses/submissions').send(submission({ submissionKey: key }));
    expect(retry.status).toBe(200);
    expect(retry.body.data.id).toBe(first.body.data.id);
    expect(await Business.countDocuments()).toBe(1);
    // the key is per person: another user's key never returns this listing
    const other = await loginAs(app, 'user');
    const theirs = await other.agent.post('/api/v1/businesses/submissions').send(submission({ name: 'Other Shop', contact: { phone: '9123456789' }, submissionKey: key }));
    expect(theirs.status).toBe(201);
    expect(theirs.body.data.id).not.toBe(first.body.data.id);
  });

  it('identical requests sent at the same moment save exactly one listing', async () => {
    const { agent } = await loginAs(app, 'user');
    const same = await Promise.all(Array.from({ length: 5 }, () => agent.post('/api/v1/businesses/submissions').send(submission({ submissionKey: 'race-key-0001' }))));
    expect(same.filter((r) => r.status === 201)).toHaveLength(1);
    expect(same.filter((r) => r.status === 200)).toHaveLength(4);
    expect(new Set(same.map((r) => r.body.data.id)).size).toBe(1);
    // without a key (e.g. two tabs), the database still allows only one
    const noKey = await Promise.all(Array.from({ length: 4 }, () => agent.post('/api/v1/businesses/submissions').send(submission({ name: 'Racing Tiffins', contact: { phone: '9555555555' } }))));
    expect(noKey.filter((r) => r.status === 201)).toHaveLength(1);
    expect(noKey.filter((r) => r.status === 409)).toHaveLength(3);
    expect(await Business.countDocuments({ nameKey: 'racingtiffins' })).toBe(1);
  });

  it('limits how many listings one person can publish in a day', async () => {
    const session = await loginAs(app, 'user');
    for (let i = 0; i < SUBMISSION_LIMITS.maxPerDay; i += 1) {
      await submitAs('user', { name: `Shop ${i}`, contact: { phone: `90000000${String(i).padStart(2, '0')}` } }, session);
    }
    const over = await session.agent.post('/api/v1/businesses/submissions').send(submission({ name: 'One Too Many', contact: { phone: '9111111111' } }));
    expect(over.status).toBe(409);
  });

  it('My Businesses lists only the caller’s own submissions with status and reason', async () => {
    const a = await submitAs('user');
    const b = await submitAs('user', { name: 'Other Person Shop', address: { line: 'Market Street', area: 'Ithanagar' }, contact: { phone: '9123456789' } });
    const mine = await a.agent.get('/api/v1/businesses/mine');
    expect(mine.body.data.map((x) => x.name)).toEqual(['Lakshmi Tiffins']);
    expect(mine.body.data[0]).toMatchObject({ status: 'published', submittedAt: expect.any(String) });

    const own = await a.agent.get(`/api/v1/businesses/mine/${a.id}`);
    expect(own.status).toBe(200);
    const notOwn = await a.agent.get(`/api/v1/businesses/mine/${b.id}`);
    expect(notOwn.status).toBe(404);
  });
});

describe('admin review (listings that were waiting before approval was retired)', () => {
  const legacyPending = async (owner) => createBusiness({ status: 'pending', submittedAt: new Date(), ownerId: owner._id, createdBy: owner._id, categoryId: food._id, subcategoryId: tiffin._id });

  it('only admins can list, approve or reject them', async () => {
    const owner = (await loginAs(app, 'user')).user;
    const { _id } = await legacyPending(owner);
    const id = String(_id);
    for (const role of ['user', 'owner']) {
      const { agent } = await loginAs(app, role);
      expect((await agent.get('/api/v1/admin/submissions')).status).toBe(403);
      expect((await agent.post(`/api/v1/admin/submissions/${id}/approve`)).status).toBe(403);
      expect((await agent.post(`/api/v1/admin/submissions/${id}/reject`).send({ reason: 'Not real' })).status).toBe(403);
    }
    const anon = await request(app).post(`/api/v1/admin/submissions/${id}/approve`).set('Origin', TEST_ORIGIN);
    expect(anon.status).toBe(401);
    expect((await Business.findById(id).lean()).status).toBe('pending');
  });

  it('admin approves an old waiting listing: it goes live and the submitter becomes owner', async () => {
    const owner = (await loginAs(app, 'user')).user;
    const b = await legacyPending(owner);
    const id = String(b._id);
    const admin = await loginAs(app, 'admin');
    const queue = await admin.agent.get('/api/v1/admin/submissions');
    expect(queue.body.data.map((x) => x.id)).toEqual([id]);
    const res = await admin.agent.post(`/api/v1/admin/submissions/${id}/approve`);
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ status: 'published', reviewedBy: { id: String(admin.user._id) } });
    expect((await User.findById(owner._id).lean()).role).toBe('owner');
    expect((await admin.agent.post(`/api/v1/admin/submissions/${id}/approve`)).status).toBe(409);
  });

  it('the owner can also publish an old waiting listing themselves', async () => {
    const session = await loginAs(app, 'user');
    const b = await legacyPending(session.user);
    const res = await session.agent.post(`/api/v1/businesses/${b._id}/submit`);
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('published');
  });

  it('rejection still needs a reason, which only the owner and admins can read', async () => {
    const session = await loginAs(app, 'user');
    const b = await legacyPending(session.user);
    const id = String(b._id);
    const admin = await loginAs(app, 'admin');
    expect((await admin.agent.post(`/api/v1/admin/submissions/${id}/reject`).send({})).status).toBe(400);
    const res = await admin.agent.post(`/api/v1/admin/submissions/${id}/reject`).send({ reason: 'Please add a clear shop front photo.' });
    expect(res.status).toBe(200);
    const mine = await session.agent.get(`/api/v1/businesses/mine/${id}`);
    expect(mine.body.data).toMatchObject({ status: 'rejected', rejectionReason: 'Please add a clear shop front photo.' });
    expect((await request(app).get(`/api/v1/businesses/${b.slug}`)).status).toBe(404);
    const list = await request(app).get('/api/v1/businesses');
    expect(JSON.stringify(list.body)).not.toContain('shop front photo');
  });

  it('only pending listings can be reviewed; verification needs a live listing', async () => {
    const { agent } = await loginAs(app, 'admin');
    const draft = await createBusiness({ status: 'draft', submittedAt: new Date() });
    expect((await agent.post(`/api/v1/admin/submissions/${draft._id}/approve`)).status).toBe(409);
    expect((await agent.post(`/api/v1/admin/submissions/${draft._id}/reject`).send({ reason: 'Incomplete' })).status).toBe(409);
    expect((await agent.patch(`/api/v1/admin/businesses/${draft._id}/verify`).send({ isVerified: true })).status).toBe(409);
    expect((await agent.post('/api/v1/admin/submissions/64b000000000000000000000/approve')).status).toBe(404);
  });
});

describe('public visibility', () => {
  it('drafts, old pending and rejected listings never appear in public lists, filters or detail', async () => {
    const owner = (await loginAs(app, 'user')).user;
    const hidden = [
      await createBusiness({ status: 'draft', name: 'Draft Place', ownerId: owner._id }),
      await createBusiness({ status: 'pending', name: 'Pending Place', ownerId: owner._id }),
      await createBusiness({ status: 'rejected', name: 'Rejected Place', ownerId: owner._id }),
    ];
    for (const query of [{}, { area: 'Bose Road' }]) {
      const res = await request(app).get('/api/v1/businesses').query(query);
      expect(res.status).toBe(200);
      expect(res.body.data).toEqual([]);
    }
    for (const b of hidden) expect((await request(app).get(`/api/v1/businesses/${b.slug}`)).status).toBe(404);
  });

  it('offers/reviews guards: content of non-approved businesses stays private', async () => {
    const statuses = ['draft', 'pending', 'rejected', 'hidden', 'archived'];
    const hiddenOnes = [];
    for (const status of statuses) hiddenOnes.push(await createBusiness({ status }));
    const live = await createBusiness({ status: 'published' });
    for (const b of hiddenOnes) await expect(assertPublished(b._id)).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
    await expect(assertPublished(live._id)).resolves.toBeTruthy();
    const visible = await getPublishedIds([...hiddenOnes.map((b) => b._id), live._id]);
    expect([...visible]).toEqual([String(live._id)]);
  });
});

describe('owner editing', () => {
  it('a draft is edited freely, then published by its owner; publishing twice is harmless', async () => {
    const { id, agent } = await submitAs('user', { submit: undefined });
    const edit = await agent.patch(`/api/v1/businesses/${id}`).send({
      name: 'Lakshmi Tiffin Centre',
      address: { line: 'Opp. Bus Stand', area: 'Bose Road' },
    });
    expect(edit.status).toBe(200);
    expect(edit.body.data).toMatchObject({ name: 'Lakshmi Tiffin Centre', status: 'draft' });
    const publish = await agent.post(`/api/v1/businesses/${id}/submit`);
    expect(publish.status).toBe(200);
    expect(publish.body.data).toMatchObject({ status: 'published', rejectionReason: null });
    const again = await agent.post(`/api/v1/businesses/${id}/submit`);
    expect(again.status).toBe(200);
    expect(again.body.data.status).toBe('published');
  });

  it('editing a listing into a copy of another is refused', async () => {
    const session = await loginAs(app, 'user');
    await submitAs('user', {}, session);
    const draft = await submitAs('user', { name: 'Second Shop', contact: { phone: '9123456789' }, submit: undefined }, session);
    const clash = await session.agent.patch(`/api/v1/businesses/${draft.id}`).send({ name: 'Lakshmi Tiffins' });
    expect(clash.status).toBe(409);
    expect((await Business.findById(draft.id).lean()).name).toBe('Second Shop');
  });

  it('once live, material fields are admin-only; details, hours and photos stay editable', async () => {
    const { id, agent } = await submitAs('user');

    for (const change of [
      { name: 'New Name' },
      { address: { line: 'Elsewhere', area: 'Kothapeta' } },
      { location: { lat: 16.25, lng: 80.65 } },
      { categoryId: String(shopping._id) },
      { subcategoryId: String(tiffin._id) },
    ]) {
      const res = await agent.patch(`/api/v1/businesses/${id}`).send(change);
      expect(res.status).toBe(403);
    }
    const ok = await agent.patch(`/api/v1/businesses/${id}`).send({
      description: 'Now serving lunch too',
      openingHours: [{ day: 1, open: '06:30', close: '15:00' }],
      photos: [photo('a'), photo('b')],
      contact: { phone: '+91 98765 43210', whatsapp: '9876543210' },
    });
    expect(ok.status).toBe(200);
    expect(ok.body.data.status).toBe('published'); // stays live; minor edits don't need review
    const noPhone = await agent.patch(`/api/v1/businesses/${id}`).send({ contact: { whatsapp: '9876543210' } });
    expect(noPhone.status).toBe(400);
  });

  it('users cannot edit, submit or read another owner’s business by guessing its ID', async () => {
    const victim = await submitAs('user');
    const attacker = await loginAs(app, 'user');
    expect((await attacker.agent.patch(`/api/v1/businesses/${victim.id}`).send({ description: 'pwned' })).status).toBe(404);
    expect((await attacker.agent.post(`/api/v1/businesses/${victim.id}/submit`)).status).toBe(404);
    expect((await attacker.agent.get(`/api/v1/businesses/mine/${victim.id}`)).status).toBe(404);
    expect((await attacker.agent.patch(`/api/v1/businesses/${victim.id}`).send({ status: 'published' })).status).toBe(400);
    const stored = await Business.findById(victim.id).lean();
    expect(stored.description).toBe('Idli, dosa and pesarattu');
    expect(stored.status).toBe('published');
  });
});

describe('category migration', () => {
  it('moves old flat category references to main + subcategory and backfills name keys (dry run first)', async () => {
    const legacy = await Business.collection.insertOne({
      name: 'Old Listing',
      slug: 'old-listing',
      categoryId: tiffin._id, // a (now) subcategory stored as the category
      kind: 'food',
      address: { line: 'x', area: 'Main Road' },
      location: { type: 'Point', coordinates: [80.64, 16.23] },
      status: 'published',
    });
    const dry = await migrateCategoryReferences({ dryRun: true });
    expect(dry).toMatchObject({ remapped: 1, keyed: 1, dryRun: true });
    expect((await Business.findById(legacy.insertedId).lean()).subcategoryId).toBeUndefined();

    await migrateCategoryReferences({ dryRun: false });
    const after = await Business.findById(legacy.insertedId).lean();
    expect(String(after.categoryId)).toBe(String(food._id));
    expect(String(after.subcategoryId)).toBe(String(tiffin._id));
    expect(after.nameKey).toBe('oldlisting');
    expect((await migrateCategoryReferences({ dryRun: false })).examined).toBe(0);
  });
});

describe('existing duplicates (saved before duplicate keys)', () => {
  it('reports duplicate groups without changing them; --apply keys only the rest; nothing is deleted', async () => {
    const owner = (await loginAs(app, 'user')).user;
    const base = { categoryId: food._id, subcategoryId: tiffin._id, contact: { phone: '+91 98765 43210' }, address: { line: 'x', area: 'Bose Road' } };
    // Old rows written directly, as they were before the keys existed.
    const raw = (doc) => Business.collection.insertOne({ kind: 'service', location: { type: 'Point', coordinates: [80.64, 16.23] }, ...doc });
    const a = await raw({ ...base, name: 'Ganesh Tiffins', nameKey: 'ganeshtiffins', slug: 'ganesh-1', status: 'published', ownerId: owner._id, createdAt: new Date('2026-01-01') });
    const b = await raw({ ...base, name: 'Ganesh  tiffins', nameKey: 'ganeshtiffins', slug: 'ganesh-2', status: 'published', createdAt: new Date('2026-02-01') });
    const lone = await raw({ ...base, name: 'Only One', nameKey: 'onlyone', slug: 'only-one', status: 'published', contact: { phone: '9000000009' } });
    await raw({ ...base, name: 'Ganesh Tiffins', nameKey: 'ganeshtiffins', slug: 'ganesh-old', status: 'archived' });

    const found = await findDuplicateGroups();
    expect(found.groups).toHaveLength(1);
    expect(found.groups[0].field).toBe('placeDupKey');
    expect(found.groups[0].docs.map((d) => d.slug)).toEqual(['ganesh-1', 'ganesh-2']);
    expect(await Business.countDocuments({ ownerDupKey: { $exists: true } })).toBe(0); // read only

    await backfillKeys(found);
    expect(await Business.countDocuments()).toBe(4); // nothing deleted
    expect((await Business.findById(lone.insertedId).lean()).placeDupKey).toBe('onlyone|bose road|9000000009');
    for (const id of [a.insertedId, b.insertedId]) {
      const d = await Business.findById(id).lean();
      expect(d.placeDupKey).toBeUndefined();
      expect(d.status).toBe('published');
    }
    // A new copy of an old, un-keyed listing is still refused (checked by fields, not only keys).
    const { agent } = await loginAs(app, 'user');
    const copy = await agent.post('/api/v1/businesses/submissions').send(submission({ name: 'Ganesh Tiffins' }));
    expect(copy.status).toBe(409);
  });
});
