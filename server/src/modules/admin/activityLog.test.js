import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { buildTestApp, connectTestDb, disconnectTestDb, clearTestDb } from '../../tests/helpers.js';
import { loginAs, createBusiness, createCategory } from '../../tests/factories.js';
import { ModerationAudit } from '../moderation/audit.model.js';

/*
 * Every staff change to businesses, events, offers and categories is in the activity log
 * (Stage 3 audit: Hide / Verify and other admin actions used to leave no entry at all).
 * Owners changing their own listings are not logged.
 */
let app;
beforeAll(async () => {
  await connectTestDb();
  app = buildTestApp();
});
afterAll(disconnectTestDb);
beforeEach(clearTestDb);

const entries = async () => (await ModerationAudit.find().sort({ createdAt: 1, _id: 1 }).lean()).map((e) => `${e.contentType}:${e.action}:${e.title ?? ''}`);
const day = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

describe('activity log for staff changes', () => {
  it('business: hide, publish, edit, verify, unverify and archive are each logged with the admin and the name', async () => {
    const { agent, user: admin } = await loginAs(app, 'admin');
    const b = await createBusiness({ name: 'Ravi Tiffins' });
    const id = String(b._id);
    expect((await agent.patch(`/api/v1/businesses/${id}`).send({ status: 'hidden' })).status).toBe(200);
    expect((await agent.patch(`/api/v1/businesses/${id}`).send({ status: 'published' })).status).toBe(200);
    expect((await agent.patch(`/api/v1/businesses/${id}`).send({ description: 'Idli and dosa every morning' })).status).toBe(200);
    expect((await agent.patch(`/api/v1/admin/businesses/${id}/verify`).send({ isVerified: true })).status).toBe(200);
    expect((await agent.patch(`/api/v1/admin/businesses/${id}/verify`).send({ isVerified: false })).status).toBe(200);
    expect((await agent.delete(`/api/v1/businesses/${id}`)).status).toBe(200);
    expect(await entries()).toEqual([
      'business:unpublish:Ravi Tiffins',
      'business:publish:Ravi Tiffins',
      'business:edit:Ravi Tiffins',
      'business:verify:Ravi Tiffins',
      'business:unverify:Ravi Tiffins',
      'business:archive:Ravi Tiffins',
    ]);
    const all = await ModerationAudit.find().lean();
    expect(all.every((e) => String(e.adminId) === String(admin._id ?? admin.id) && String(e.contentId) === id)).toBe(true);
    // ...and the activity log page reads them back.
    const log = await agent.get('/api/v1/admin/moderation/audit').query({ contentType: 'business' });
    expect(log.status).toBe(200);
    expect(log.body.data.map((e) => e.action)).toEqual(expect.arrayContaining(['verify', 'unverify', 'unpublish', 'archive']));
  });

  it('an owner editing their own listing is not logged', async () => {
    const { agent, user: owner } = await loginAs(app, 'owner');
    const b = await createBusiness({ name: 'Owner Shop', ownerId: owner._id ?? owner.id, status: 'draft' });
    expect((await agent.patch(`/api/v1/businesses/${b._id}`).send({ description: 'Fresh vegetables daily' })).status).toBe(200);
    expect(await entries()).toEqual([]);
  });

  it('categories: create and edit are logged', async () => {
    const { agent } = await loginAs(app, 'admin');
    const res = await agent.post('/api/v1/categories').send({ name: { en: 'Tuition Centres' }, type: 'business' });
    expect(res.status).toBe(201);
    expect((await agent.patch(`/api/v1/categories/${res.body.data.id}`).send({ name: { en: 'Tuition & Coaching' } })).status).toBe(200);
    expect(await entries()).toEqual(['category:create:Tuition Centres', 'category:edit:Tuition & Coaching']);
  });

  it('events: an admin creating, hiding and removing an event is logged', async () => {
    const { agent } = await loginAs(app, 'admin');
    const cat = await createCategory({ type: 'event', name: { en: 'Cultural' }, slug: 'cultural' });
    const res = await agent.post('/api/v1/events').send({
      title: 'Book Fair',
      categoryId: String(cat._id),
      startAt: `${day(5)}T09:00`,
      endAt: `${day(5)}T12:00`,
      venue: { name: 'School grounds', address: 'Main Road, Tenali', area: 'Main Road' },
      organizerName: 'Readers Club',
      status: 'published',
    });
    expect(res.status).toBe(201);
    const id = res.body.data.id;
    expect((await agent.patch(`/api/v1/events/${id}`).send({ status: 'hidden' })).status).toBe(200);
    expect((await agent.delete(`/api/v1/events/${id}`)).status).toBe(200);
    expect(await entries()).toEqual(['event:publish:Book Fair', 'event:unpublish:Book Fair', 'event:archive:Book Fair']);
  });

  it('offers: staff changes are logged, the owner managing their own offer is not', async () => {
    const { agent: ownerAgent, user: owner } = await loginAs(app, 'owner');
    const b = await createBusiness({ name: 'Padma Meals', ownerId: owner._id ?? owner.id });
    const made = await ownerAgent.post('/api/v1/offers').send({ businessId: String(b._id), title: 'Lunch 10% off', description: '', discountLabel: '10% off', terms: 'Weekdays only, show ID.', validFrom: day(0), validTo: day(10) });
    expect(made.status).toBe(201);
    expect((await ownerAgent.patch(`/api/v1/offers/${made.body.data.id}`).send({ discountLabel: '15% off' })).status).toBe(200);
    expect(await entries()).toEqual([]);

    const { agent } = await loginAs(app, 'admin');
    expect((await agent.patch(`/api/v1/offers/${made.body.data.id}`).send({ discountLabel: '12% off' })).status).toBe(200);
    expect((await agent.delete(`/api/v1/offers/${made.body.data.id}`)).status).toBe(200);
    expect(await entries()).toEqual(['offer:edit:Lunch 10% off', 'offer:unpublish:Lunch 10% off']);
  });
});
