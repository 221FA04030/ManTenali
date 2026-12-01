import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from 'vitest';
import request from 'supertest';
import { buildTestApp, connectTestDb, disconnectTestDb, clearTestDb } from '../../tests/helpers.js';
import { createBusiness, createCategory, loginAs } from '../../tests/factories.js';
import { caching } from './cacheSwitch.js';
import { cachedRead, clearReadCache, invalidateReads, FRESH_MS, MAX_STALE_MS } from './readCache.js';
import { invalidateCategoryCache } from '../../modules/categories/categories.service.js';
import { invalidateSessionUsers } from '../../modules/users/users.service.js';
import { Business } from '../../modules/businesses/businesses.model.js';
import { Category } from '../../modules/categories/categories.model.js';

let app;
beforeAll(async () => {
  await connectTestDb();
  app = buildTestApp();
});
afterAll(disconnectTestDb);
beforeEach(async () => {
  await clearTestDb();
  caching.enabled = true;
  clearReadCache();
  invalidateCategoryCache();
  invalidateSessionUsers();
});
afterEach(() => {
  caching.enabled = false;
  vi.useRealTimers();
});

const timing = (res) => res.headers['server-timing'] ?? '';

describe('Server-Timing', () => {
  it('reports database work and the cache state of public reads', async () => {
    await createBusiness();
    const first = await request(app).get('/api/v1/businesses');
    expect(timing(first)).toMatch(/^app;dur=[\d.]+, db;dur=[\d.]+;desc="\d+ queries, \d+ rounds", cache;desc="miss"$/);
    const second = await request(app).get('/api/v1/businesses');
    expect(timing(second)).toMatch(/cache;desc="hit"/);
    expect(timing(second)).not.toMatch(/db;dur/); // answered without the database
    expect(second.body).toEqual(first.body);
  });
});

describe('public read cache', () => {
  it('serves fresh, then stale while refreshing once in the background, then reloads', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    let n = 0;
    const loader = vi.fn(async () => (n += 1));
    expect(await cachedRead('k', loader)).toBe(1);
    expect(await cachedRead('k', loader)).toBe(1); // fresh
    vi.setSystemTime(Date.now() + FRESH_MS + 1);
    expect(await cachedRead('k', loader)).toBe(1); // stale copy at once...
    await vi.waitFor(() => expect(loader).toHaveBeenCalledTimes(2)); // ...one refresh behind it
    await new Promise((r) => setImmediate(r));
    expect(await cachedRead('k', loader)).toBe(2);
    vi.setSystemTime(Date.now() + FRESH_MS + MAX_STALE_MS + 1);
    expect(await cachedRead('k', loader)).toBe(3); // too old: loaded again before answering
  });

  it('shares one load between concurrent requests and never keeps a failed load', async () => {
    const loader = vi.fn(async () => 'v');
    const [a, b] = await Promise.all([cachedRead('x', loader), cachedRead('x', loader)]);
    expect([a, b]).toEqual(['v', 'v']);
    expect(loader).toHaveBeenCalledTimes(1);
    const failing = vi.fn().mockRejectedValueOnce(new Error('db down')).mockResolvedValue('ok');
    await expect(cachedRead('y', failing)).rejects.toThrow('db down');
    expect(await cachedRead('y', failing)).toBe('ok');
  });

  it('a load that overlaps a write is not kept', async () => {
    let release;
    const slow = () => new Promise((r) => (release = r));
    const pending = cachedRead('z', slow);
    await new Promise((r) => setImmediate(r)); // the load has started
    invalidateReads();
    release('old');
    expect(await pending).toBe('old');
    expect(await cachedRead('z', async () => 'new')).toBe('new');
  });

  it('a successful write through the API shows in the next public read', async () => {
    const b = await createBusiness({ name: 'Old Name' });
    await request(app).get(`/api/v1/businesses/${b.slug}`);
    const { agent } = await loginAs(app, 'admin');
    const patch = await agent.patch(`/api/v1/businesses/${b._id}`).send({ description: 'Fresh description' });
    expect(patch.status).toBe(200);
    const after = await request(app).get(`/api/v1/businesses/${b.slug}`);
    expect(after.body.data.description).toBe('Fresh description');
    expect(timing(after)).toMatch(/cache;desc="miss"/);
  });

  it('a failed write and sign-in requests leave the cache alone', async () => {
    await createBusiness();
    await request(app).get('/api/v1/businesses');
    const { agent } = await loginAs(app, 'user'); // POST /auth/login
    await agent.post('/api/v1/reports').send({ targetType: 'suggestion', reason: 'idea', details: 'x' }); // 400
    const res = await request(app).get('/api/v1/businesses');
    expect(timing(res)).toMatch(/cache;desc="hit"/);
  });

  it('viewer-specific reads bypass the cache for signed-in people', async () => {
    const b = await createBusiness({ status: 'draft' });
    const { agent } = await loginAs(app, 'admin');
    // An admin can preview a draft; that answer must never be served to visitors.
    expect((await agent.get(`/api/v1/businesses/${b.slug}`)).status).toBe(200);
    expect((await request(app).get(`/api/v1/businesses/${b.slug}`)).status).toBe(404);
    const home = await agent.get('/api/v1/home');
    expect(timing(home)).not.toMatch(/cache;desc/);
  });

  it('time-limited data is reloaded once its stale window has passed', async () => {
    await createBusiness();
    const r1 = await request(app).get('/api/v1/businesses');
    expect(r1.body.meta.total).toBe(1);
    await Business.deleteMany({}); // a change made outside this server
    expect((await request(app).get('/api/v1/businesses')).body.meta.total).toBe(1); // still the cached copy
    clearReadCache(); // = the window has passed
    expect((await request(app).get('/api/v1/businesses')).body.meta.total).toBe(0);
  });
});

describe('category cache', () => {
  it('admin edits show immediately in the public list', async () => {
    const c = await createCategory({ name: { en: 'Before' }, slug: 'cat-a' });
    expect((await request(app).get('/api/v1/categories?type=business')).body.data[0].name.en).toBe('Before');
    const { agent } = await loginAs(app, 'admin');
    await agent.patch(`/api/v1/categories/${c._id}`).send({ name: { en: 'After' } }).expect(200);
    expect((await request(app).get('/api/v1/categories?type=business')).body.data[0].name.en).toBe('After');
  });

  it('a category created elsewhere still resolves on business cards', async () => {
    await request(app).get('/api/v1/categories?type=business'); // loads the (empty) list
    const cat = await Category.create({ name: { en: 'New Elsewhere' }, slug: 'new-elsewhere', type: 'business' });
    await createBusiness({ categoryId: cat._id });
    const res = await request(app).get('/api/v1/businesses');
    expect(res.body.data[0].category.name.en).toBe('New Elsewhere');
  });
});

describe('signed-in user cache', () => {
  it('a block applies to the very next request', async () => {
    const { agent, user } = await loginAs(app, 'user');
    expect((await agent.get('/api/v1/auth/me')).status).toBe(200);
    const { agent: admin } = await loginAs(app, 'admin');
    await admin.patch(`/api/v1/admin/users/${user._id}`).send({ status: 'blocked' }).expect(200);
    expect((await agent.get('/api/v1/auth/me')).status).toBe(403);
  });

  it('a role change applies to the very next request', async () => {
    const { agent, user } = await loginAs(app, 'user');
    expect((await agent.get('/api/v1/admin/users')).status).toBe(403);
    const { agent: admin } = await loginAs(app, 'admin');
    await admin.patch(`/api/v1/admin/users/${user._id}`).send({ role: 'admin' }).expect(200);
    expect((await agent.get('/api/v1/admin/users')).status).toBe(200);
  });

  it('saves the user lookup on repeat requests', async () => {
    const { agent } = await loginAs(app, 'user');
    await agent.get('/api/v1/favorites');
    const res = await agent.get('/api/v1/favorites');
    const queries = Number(/(\d+) queries/.exec(timing(res))?.[1] ?? 0);
    // favorites list only (the session user came from memory)
    expect(queries).toBe(1);
  });
});
