import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { buildTestApp, connectTestDb, disconnectTestDb, clearTestDb, TEST_ORIGIN } from '../../tests/helpers.js';
import { loginAs, createUser } from '../../tests/factories.js';
import { User } from '../users/users.model.js';
import { Post, PostComment } from '../community/community.model.js';
import { Listing } from '../marketplace/marketplace.model.js';
import { News } from '../news/news.model.js';
import { AdminAudit } from '../access/adminAudit.model.js';
import { ModerationAudit } from '../moderation/audit.model.js';
import { invalidateRoles } from '../access/access.service.js';

let app;
beforeAll(async () => {
  await connectTestDb();
  app = buildTestApp();
});
afterAll(disconnectTestDb);
beforeEach(async () => {
  await clearTestDb();
  invalidateRoles();
});

const ad = (sellerId, over = {}) =>
  Listing.create({
    title: 'Redmi Note 12, 6GB RAM',
    description: 'Used for one year, no scratches, with box and charger. Battery is good.',
    category: 'mobiles',
    subcategory: 'smartphones',
    listingType: 'sale',
    price: 8500,
    priceUnit: 'total',
    condition: 'good',
    images: [],
    location: { area: 'Hostels', city: 'Tenali' },
    contact: { phone: '+91 98765 43210' },
    sellerId,
    status: 'active',
    publishedAt: new Date(),
    expiresAt: new Date(Date.now() + 86_400_000),
    ...over,
  });

describe('admin: remove an account', () => {
  it('removes the account and its posts, comments and ads; logged; the person is signed out', async () => {
    const { agent: admin } = await loginAs(app, 'admin');
    const { agent: victim, user } = await loginAs(app, 'user');
    const post = await Post.create({ authorId: user._id, kind: 'update', text: 'Selling my old books near the hostel', status: 'published' });
    const other = await createUser();
    const otherPost = await Post.create({ authorId: other._id, kind: 'question', text: 'Where is the library?', status: 'published' });
    await PostComment.create({ postId: otherPost._id, authorId: user._id, text: 'Next to the canteen', status: 'published' });
    await ad(user._id);
    expect((await victim.get('/api/v1/auth/me')).status).toBe(200);

    const res = await admin.delete(`/api/v1/admin/users/${user._id}`).send({ reason: 'Spam account' });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ deleted: true, removed: { posts: 1, comments: 1, listings: 1, reviews: 0 } });
    expect(await User.findById(user._id)).toBeNull();
    expect(await Post.findById(post._id)).toBeNull();
    expect(await PostComment.countDocuments({ authorId: user._id })).toBe(0);
    expect(await Listing.countDocuments({ sellerId: user._id })).toBe(0);
    expect(await Post.findById(otherPost._id)).not.toBeNull(); // someone else's post stays
    expect((await victim.get('/api/v1/auth/me')).status).toBe(401);
    const log = await AdminAudit.findOne({ action: 'user.delete' }).lean();
    expect(log).toMatchObject({ result: 'success', targetId: String(user._id), note: 'Spam account' });
    expect(await ModerationAudit.countDocuments({ action: 'delete' })).toBe(3);
  });

  it('is refused for your own account, for anyone with more access, without users.manage, and for signed-out callers', async () => {
    const { agent: admin, user: me } = await loginAs(app, 'admin');
    const superAdmin = await createUser({ role: 'super_admin' });
    expect((await admin.delete(`/api/v1/admin/users/${me._id}`)).status).toBe(403);
    expect((await admin.delete(`/api/v1/admin/users/${superAdmin._id}`)).status).toBe(403);
    expect(await AdminAudit.countDocuments({ action: 'user.delete', result: 'denied' })).toBe(2);

    const target = await createUser();
    const { agent: mod } = await loginAs(app, 'moderator'); // can view users, not manage them
    expect((await mod.delete(`/api/v1/admin/users/${target._id}`)).status).toBe(403);
    const { agent: plain } = await loginAs(app, 'user');
    expect((await plain.delete(`/api/v1/admin/users/${target._id}`)).status).toBe(403);
    expect((await request(app).delete(`/api/v1/admin/users/${target._id}`).set('Origin', TEST_ORIGIN)).status).toBe(401);
    expect(await User.findById(target._id)).not.toBeNull();
  });
});

describe('admin: marketplace', () => {
  it('edits any ad without sending it back to review (logged), and filters by category and type', async () => {
    const seller = await createUser();
    const phone = await ad(seller._id);
    await ad(seller._id, { title: 'Single room near Vignan', category: 'rooms', subcategory: (await import('../marketplace/marketplace.categories.js')).MARKET_CATEGORIES.find((c) => c.key === 'rooms').subcategories[0].key, listingType: 'rent', condition: undefined });
    const { agent: mod } = await loginAs(app, 'moderator');

    const res = await mod.patch(`/api/v1/admin/marketplace/${phone._id}`).send({ title: 'Redmi Note 12 (6GB), price dropped', price: 7900 });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ title: 'Redmi Note 12 (6GB), price dropped', price: 7900, status: 'active' });
    expect(await ModerationAudit.findOne({ action: 'edit', contentType: 'listing' }).lean()).toMatchObject({ title: 'Redmi Note 12 (6GB), price dropped' });

    const rooms = (await mod.get('/api/v1/admin/marketplace?status=active&category=hostels,rooms')).body.data;
    expect(rooms.map((l) => l.title)).toEqual(['Single room near Vignan']);
    const rents = (await mod.get('/api/v1/admin/marketplace?status=active&listingType=rent')).body.data;
    expect(rents).toHaveLength(1);

    const { agent: plain } = await loginAs(app, 'user');
    expect((await plain.patch(`/api/v1/admin/marketplace/${phone._id}`).send({ title: 'Hijacked title here' })).status).toBe(403);
  });
});

describe('admin: news', () => {
  it('create, edit, publish, unpublish and remove are each logged', async () => {
    const { agent } = await loginAs(app, 'content_manager');
    const created = await agent.post('/api/v1/news').send({ title: 'Hackathon at Vignan', summary: 'A 24-hour hackathon for all branches.', type: 'opportunity', sourceName: 'Vignan T&P cell' });
    expect(created.status).toBe(201);
    const id = created.body.data.id;
    expect((await agent.patch(`/api/v1/news/${id}`).send({ summary: 'A 24-hour hackathon open to all branches.' })).status).toBe(200);
    expect((await agent.patch(`/api/v1/news/${id}`).send({ status: 'published' })).status).toBe(200);
    expect((await agent.patch(`/api/v1/news/${id}`).send({ status: 'hidden' })).status).toBe(200);
    expect((await agent.delete(`/api/v1/news/${id}`)).status).toBe(200);
    expect((await News.findById(id).lean()).status).toBe('archived');
    const actions = (await ModerationAudit.find({ contentType: 'news' }).sort({ createdAt: 1, _id: 1 }).lean()).map((a) => a.action);
    expect(actions).toEqual(['create', 'edit', 'publish', 'unpublish', 'archive']);
  });

  it('the dashboard lists recently added content for the modules the person manages', async () => {
    const seller = await createUser();
    await ad(seller._id, { title: 'Hero Splendor for rent' });
    const { agent } = await loginAs(app, 'admin');
    const content = (await agent.get('/api/v1/admin/overview')).body.data.recent.content;
    expect(content.map((c) => [c.type, c.title])).toContainEqual(['listing', 'Hero Splendor for rent']);
    const { agent: cm } = await loginAs(app, 'content_manager'); // no marketplace.manage
    expect((await cm.get('/api/v1/admin/overview')).body.data.recent.content.some((c) => c.type === 'listing')).toBe(false);
  });
});
