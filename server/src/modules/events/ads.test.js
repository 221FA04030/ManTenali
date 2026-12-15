import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { buildTestApp, connectTestDb, disconnectTestDb, clearTestDb } from '../../tests/helpers.js';
import { loginAs, createCategory } from '../../tests/factories.js';
import { toIstDate, istStartOfDay, istEndOfDay } from '../../common/utils/dates.js';

/** Events & Ads: advertisements share the events module, its API and its moderation flow. */
const { Event } = await import('./events.model.js');

let app;
let eventCat;
beforeAll(async () => {
  await connectTestDb();
  app = buildTestApp();
});
afterAll(disconnectTestDb);
beforeEach(async () => {
  await clearTestDb();
  eventCat = await createCategory({ type: 'event', slug: 'festivals', name: { en: 'Festivals' } });
});

const DAY = 86_400_000;
const day = (n) => toIstDate(new Date(Date.now() + n * DAY));
let seq = 0;

const adBody = (o = {}) => ({
  kind: 'ad',
  title: 'Admissions open: Spoken English',
  description: 'Weekend batches for students.',
  adCategory: 'education',
  businessName: 'Tenali Language Centre',
  contactPerson: 'Ravi Kumar',
  contactPhone: '+91 98480 12345',
  websiteUrl: 'https://example.com/tlc',
  validFrom: day(0),
  validTo: day(30),
  ...o,
});

async function submitAd(o = {}, session) {
  const s = session ?? (await loginAs(app, 'user'));
  const res = await s.agent.post('/api/v1/events/submissions').send(adBody(o));
  if (res.status !== 201) throw new Error(`ad submit failed: ${res.status} ${JSON.stringify(res.body)}`);
  return { ...s, res, id: res.body.data.id, slug: res.body.data.slug };
}

/** A published record written directly (legacy events have no `kind` at all). */
async function stored(o = {}) {
  seq += 1;
  return Event.create({
    title: `Stored ${seq}`,
    slug: `stored-${seq}`,
    status: 'published',
    startAt: new Date(Date.now() + DAY),
    endAt: new Date(Date.now() + DAY + 3_600_000),
    ...o,
  });
}
const storedEvent = (o = {}) =>
  stored({ categoryId: eventCat._id, organizerName: 'Org', venue: { name: 'Hall', address: 'Main Road', area: 'Main Road' }, ...o });
const storedAd = (o = {}) =>
  stored({ kind: 'ad', adCategory: 'food', businessName: 'Biz', contactPerson: 'Anu', contactPhone: '9848012345', ...o });

describe('submitting an advertisement', () => {
  it('creates a private pending ad with validity dates; no evidence is needed', async () => {
    const { res } = await submitAd();
    expect(res.body.data).toMatchObject({
      kind: 'ad',
      status: 'pending_review',
      source: 'community',
      businessName: 'Tenali Language Centre',
      contactPerson: 'Ravi Kumar',
      adCategory: 'education',
      validFrom: day(0),
      validTo: day(30),
      evidence: [],
    });
    // Never event-only fields on an ad.
    for (const k of ['venue', 'organizerName', 'startLocal', 'endLocal', 'category']) expect(res.body.data).not.toHaveProperty(k);
    const doc = await Event.findById(res.body.data.id).lean();
    expect(doc.startAt.getTime()).toBe(istStartOfDay(day(0)).getTime());
    expect(doc.endAt.getTime()).toBe(istEndOfDay(day(30)).getTime());
  });

  it('validates ad fields by type and refuses event fields on an ad', async () => {
    const { agent } = await loginAs(app, 'user');
    const post = (b) => agent.post('/api/v1/events/submissions').send(b);
    for (const missing of ['businessName', 'contactPerson', 'contactPhone', 'adCategory', 'validFrom', 'validTo', 'title']) {
      const b = adBody();
      delete b[missing];
      expect((await post(b)).status, missing).toBe(400);
    }
    expect((await post(adBody({ contactPhone: 'call me' }))).status).toBe(400);
    expect((await post(adBody({ websiteUrl: 'http://insecure.example' }))).status).toBe(400);
    expect((await post(adBody({ adCategory: 'weapons' }))).status).toBe(400);
    expect((await post(adBody({ venue: { name: 'x', address: 'yyy', area: 'zz' } }))).status).toBe(400);
    expect((await post(adBody({ status: 'published' }))).status).toBe(400);
    const backwards = await post(adBody({ validFrom: day(5), validTo: day(2) }));
    expect(backwards.status).toBe(400);
    expect(backwards.body.error.details.map((d) => d.field)).toContain('body.validTo');
    expect((await post(adBody({ validFrom: day(-10), validTo: day(-1) }))).status).toBe(400); // already expired
    expect((await post(adBody({ validTo: day(400) }))).status).toBe(400); // over a year
    expect(await Event.countDocuments()).toBe(0);
  });

  it('an event body still needs its own fields and evidence (no kind = event)', async () => {
    const { agent } = await loginAs(app, 'user');
    const res = await agent.post('/api/v1/events/submissions').send({ kind: 'event', title: 'Only a title' });
    expect(res.status).toBe(400);
    expect(res.body.error.details.map((d) => d.field)).toEqual(expect.arrayContaining(['body.categoryId', 'body.venue', 'body.evidence']));
  });

  it('the submitter edits ad fields while pending; event fields are refused', async () => {
    const sub = await submitAd();
    const ok = await sub.agent.patch(`/api/v1/events/submissions/${sub.id}`).send({ businessName: 'TLC Tenali', validTo: day(45) });
    expect(ok.status).toBe(200);
    expect(ok.body.data).toMatchObject({ businessName: 'TLC Tenali', validTo: day(45) });
    const bad = await sub.agent.patch(`/api/v1/events/submissions/${sub.id}`).send({ organizerName: 'Someone' });
    expect(bad.status).toBe(400);
    const other = await loginAs(app, 'user');
    expect((await other.agent.patch(`/api/v1/events/submissions/${sub.id}`).send({ title: 'Hijack attempt' })).status).toBe(404);
  });

  it('accepts a submitter-uploaded banner, never another folder', async () => {
    const { agent } = await loginAs(app, 'user');
    const banner = { url: 'https://res.cloudinary.com/test-cloud/image/upload/v1/mana-tenali/event-submissions/ad.jpg', publicId: 'mana-tenali/event-submissions/ad' };
    const res = await agent.post('/api/v1/events/submissions').send(adBody({ bannerImage: banner }));
    expect(res.status).toBe(201);
    expect(res.body.data.bannerImage).toEqual(banner);
    const foreign = { url: 'https://res.cloudinary.com/test-cloud/image/upload/v1/mana-tenali/avatars/x.jpg', publicId: 'mana-tenali/avatars/x' };
    expect((await agent.post('/api/v1/events/submissions').send(adBody({ bannerImage: foreign }))).status).toBe(400);
  });

  it('any signed-in user may sign a submission banner upload; only admins sign event banners', async () => {
    const { agent } = await loginAs(app, 'user');
    expect((await agent.post('/api/v1/media/sign').send({ purpose: 'event_banner' })).status).toBe(403);
    expect([200, 503]).toContain((await agent.post('/api/v1/media/sign').send({ purpose: 'submission_banner' })).status);
  });
});

describe('moderating ads', () => {
  it('the queue filters by type; approve publishes, reject keeps it private', async () => {
    const ad = await submitAd();
    const ad2 = await submitAd({ title: 'Second ad here' });
    const admin = await loginAs(app, 'admin');
    expect((await admin.agent.get('/api/v1/admin/event-submissions?kind=event')).body.data).toEqual([]);
    const queue = await admin.agent.get('/api/v1/admin/event-submissions?kind=ad');
    expect(queue.body.data.map((r) => [r.id, r.kind])).toEqual([
      [ad.id, 'ad'],
      [ad2.id, 'ad'],
    ]);
    expect(queue.body.data[0]).toMatchObject({ businessName: 'Tenali Language Centre', validTo: day(30), isExpired: false });

    const ok = await admin.agent.post(`/api/v1/admin/event-submissions/${ad.id}/approve`).send({});
    expect(ok.body.data).toMatchObject({ status: 'published', kind: 'ad' });
    expect((await request(app).get(`/api/v1/events/${ad.slug}`)).body.data).toMatchObject({ kind: 'ad', businessName: 'Tenali Language Centre' });

    const no = await admin.agent.post(`/api/v1/admin/event-submissions/${ad2.id}/reject`).send({ reason: 'Not allowed here.' });
    expect(no.body.data.status).toBe('rejected');
    expect((await request(app).get(`/api/v1/events/${ad2.slug}`)).status).toBe(404);
    const mine = await ad2.agent.get('/api/v1/events/submissions/mine');
    expect(mine.body.data[0]).toMatchObject({ kind: 'ad', status: 'rejected', review: { note: 'Not allowed here.' } });
  });

  it('admins create, edit and remove ads directly', async () => {
    const admin = await loginAs(app, 'admin');
    const created = await admin.agent.post('/api/v1/events').send({ ...adBody(), status: 'published' });
    expect(created.status).toBe(201);
    expect(created.body.data).toMatchObject({ kind: 'ad', status: 'published', source: 'admin' });
    const id = created.body.data.id;
    const edited = await admin.agent.patch(`/api/v1/events/${id}`).send({ contactPhone: '9000000000', validTo: day(10) });
    expect(edited.body.data).toMatchObject({ contactPhone: '9000000000', validTo: day(10) });
    expect((await admin.agent.patch(`/api/v1/events/${id}`).send({ venue: { name: 'Hall', address: 'Main Road', area: 'Main' } })).status).toBe(400);
    expect((await admin.agent.delete(`/api/v1/events/${id}`)).body.data.status).toBe('archived');
    expect(await Event.countDocuments({ _id: id })).toBe(1); // soft delete: the record is kept
  });
});

describe('Events & Ads listing', () => {
  it('All shows both; the Events and Ads tabs show one type; legacy events (no kind) count as events', async () => {
    const legacy = await storedEvent();
    await Event.collection.updateOne({ _id: legacy._id }, { $unset: { kind: 1 } });
    const ad = await storedAd();
    const list = async (q = '') => (await request(app).get(`/api/v1/events${q}`)).body.data.map((r) => [r.id, r.kind]);
    expect(await list()).toEqual(expect.arrayContaining([[String(legacy._id), 'event'], [String(ad._id), 'ad']]));
    expect(await list('?kind=event')).toEqual([[String(legacy._id), 'event']]);
    expect(await list('?kind=ad')).toEqual([[String(ad._id), 'ad']]);
    expect(await list('?adCategory=food')).toEqual([[String(ad._id), 'ad']]);
    expect(await list(`?categoryId=${eventCat._id}`)).toEqual([[String(legacy._id), 'event']]);
  });

  it('area and near-me filters narrow events but keep ads', async () => {
    const here = await storedEvent({ venue: { name: 'Hall', address: 'Bose Road', area: 'Bose Road' } });
    await storedEvent({ venue: { name: 'Hall', address: 'Main Road', area: 'Main Road' } });
    const ad = await storedAd();
    const res = await request(app).get('/api/v1/events?area=Bose%20Road');
    expect(res.body.data.map((r) => r.id).sort()).toEqual([String(here._id), String(ad._id)].sort());
  });

  it('expired ads leave the public list and detail, and show under the admin Expired filter', async () => {
    const live = await storedAd();
    const expired = await storedAd({ startAt: new Date(Date.now() - 10 * DAY), endAt: new Date(Date.now() - DAY) });
    const pub = await request(app).get('/api/v1/events?kind=ad');
    expect(pub.body.data.map((r) => r.id)).toEqual([String(live._id)]);
    expect((await request(app).get(`/api/v1/events/${expired.slug}`)).status).toBe(404);
    expect((await request(app).get('/api/v1/events?kind=ad&includePast=true')).body.data.find((r) => r.id === String(expired._id))?.isExpired).toBe(true);

    const admin = await loginAs(app, 'admin');
    const ex = await admin.agent.get('/api/v1/admin/events?kind=ad&timing=expired');
    expect(ex.body.data.map((r) => [r.id, r.isExpired])).toEqual([[String(expired._id), true]]);
    const lv = await admin.agent.get('/api/v1/admin/events?timing=live&kind=ad');
    expect(lv.body.data.map((r) => r.id)).toEqual([String(live._id)]);
    // Admins can still open an expired ad.
    expect((await admin.agent.get(`/api/v1/admin/event-submissions/${expired._id}`)).body.data).toMatchObject({ kind: 'ad', isExpired: true });
  });

  it('Home "upcoming events" never shows ads', async () => {
    await storedAd();
    const ev = await storedEvent();
    const { nextUpcoming } = await import('./events.service.js');
    expect((await nextUpcoming(5)).map((e) => e.id)).toEqual([String(ev._id)]);
  });
});
