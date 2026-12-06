import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { buildTestApp, connectTestDb, disconnectTestDb, clearTestDb, TEST_ORIGIN } from '../../tests/helpers.js';
import { loginAs, createUser, agentFor } from '../../tests/factories.js';
import { User } from '../users/users.model.js';
import { AdminAudit } from './adminAudit.model.js';
import { BUILT_IN, PERMISSIONS } from './permissions.js';
import { invalidateRoles } from './access.service.js';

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

const audits = () => AdminAudit.find().sort({ createdAt: 1 }).lean();

describe('admin area: deny by default', () => {
  it('signed-out visitors get 401 and regular users and owners get 403 on every admin API', async () => {
    const anon = await request(app).get('/api/v1/admin/overview').set('Origin', TEST_ORIGIN);
    expect(anon.status).toBe(401);
    for (const role of ['user', 'owner']) {
      const { agent } = await loginAs(app, role);
      for (const path of ['/admin/overview', '/admin/users', '/admin/roles', '/admin/audit', '/admin/reports', '/admin/news', '/admin/moderation']) {
        expect((await agent.get(`/api/v1${path}`)).status, `${role} ${path}`).toBe(403);
      }
    }
  });

  it('an unknown role grants nothing', async () => {
    const { agent } = await loginAs(app, 'made_up_role');
    expect((await agent.get('/api/v1/admin/overview')).status).toBe(403);
    expect((await agent.get('/api/v1/auth/me')).body.data.permissions).toEqual([]);
  });

  it('each staff role reaches only its own modules', async () => {
    const mod = (await loginAs(app, 'moderator')).agent;
    expect((await mod.get('/api/v1/admin/overview')).status).toBe(200);
    expect((await mod.get('/api/v1/admin/reports')).status).toBe(200);
    expect((await mod.get('/api/v1/admin/moderation/audit')).status).toBe(200);
    expect((await mod.get('/api/v1/admin/users')).status).toBe(200);
    expect((await mod.get('/api/v1/admin/news')).status).toBe(403);
    expect((await mod.get('/api/v1/admin/audit')).status).toBe(403);
    expect((await mod.post('/api/v1/admin/roles').send({ name: 'Helpers', permissions: [] })).status).toBe(403);

    const cm = (await loginAs(app, 'content_manager')).agent;
    expect((await cm.get('/api/v1/admin/news')).status).toBe(200);
    expect((await cm.get('/api/v1/admin/events')).status).toBe(200);
    expect((await cm.get('/api/v1/admin/users')).status).toBe(403);
    expect((await cm.get('/api/v1/admin/reports')).status).toBe(403);
    // The dashboard sends a content manager no report or account-status figures.
    const cmView = (await cm.get('/api/v1/admin/overview')).body.data;
    expect(cmView.counts.reportsOpen).toBeNull();
    expect(cmView.counts.usersSuspended).toBeNull();
    expect(cmView.trends.reports).toBeNull();
    expect(cmView.queues).toMatchObject({ reportsOpen: null, listingsPending: null, eventsPending: 0, businessesPending: 0 });

    const support = (await loginAs(app, 'support')).agent;
    expect((await support.get('/api/v1/admin/users')).status).toBe(200);
    const target = await createUser();
    expect((await support.patch(`/api/v1/admin/users/${target._id}`).send({ status: 'blocked' })).status).toBe(403);
  });

  it('/auth/me tells the app the role name and permissions (from the server, never the client)', async () => {
    const { agent } = await loginAs(app, 'content_manager');
    const me = (await agent.get('/api/v1/auth/me')).body.data;
    expect(me.roleName).toBe('Content Manager');
    expect(me.permissions).toEqual(BUILT_IN.get('content_manager').permissions);
  });

  it('a role sent by the client at sign-up is refused', async () => {
    const res = await request(app)
      .post('/api/v1/auth/register')
      .set('Origin', TEST_ORIGIN)
      .send({ name: 'Sneaky', email: 'sneaky@example.com', password: 'long-enough-pass', role: 'super_admin' });
    expect(res.status).toBe(400);
    expect(await User.exists({ email: 'sneaky@example.com' })).toBeNull();
  });
});

describe('role assignment and suspension rules', () => {
  it('an admin assigns a lower role; the change applies at once and is audited', async () => {
    const { agent, user: admin } = await loginAs(app, 'admin');
    const target = await createUser();
    const targetAgent = agentFor(app);
    await targetAgent.post('/api/v1/auth/login').send({ email: target.email, password: 'correct-horse-battery' });
    expect((await targetAgent.get('/api/v1/admin/reports')).status).toBe(403);

    const res = await agent.patch(`/api/v1/admin/users/${target._id}`).send({ role: 'moderator', reason: 'Helping with reports' });
    expect(res.status).toBe(200);
    expect(res.body.data.role).toBe('moderator');
    expect((await targetAgent.get('/api/v1/admin/reports')).status).toBe(200); // no new login needed

    const [entry] = await audits();
    expect(entry).toMatchObject({ action: 'user.role_change', result: 'success', targetId: String(target._id), before: { role: 'user' }, after: { role: 'moderator' }, note: 'Helping with reports' });
    expect(String(entry.actorId)).toBe(String(admin._id));
  });

  it('nobody can give more than they have, touch someone above them, or change their own role', async () => {
    const { agent, user: admin } = await loginAs(app, 'admin');
    const sup = await createUser({ role: 'super_admin' });
    const plain = await createUser();

    const cases = [
      [plain._id, { role: 'super_admin' }, 'more access than your own'],
      [sup._id, { role: 'user' }, 'more access than you'],
      [sup._id, { status: 'blocked' }, 'more access than you'],
      [admin._id, { role: 'moderator' }, 'your own role'],
      [admin._id, { status: 'blocked' }, 'your own account'],
    ];
    for (const [id, body, msg] of cases) {
      const res = await agent.patch(`/api/v1/admin/users/${id}`).send(body);
      expect(res.status, JSON.stringify(body)).toBe(403);
      expect(res.body.error.message).toContain(msg);
    }
    expect((await User.findById(sup._id).lean()).role).toBe('super_admin');
    expect((await User.findById(plain._id).lean()).role).toBe('user');
    // Every refusal is on record.
    const denied = (await audits()).filter((a) => a.result === 'denied');
    expect(denied).toHaveLength(5);
  });

  it('a moderator (no users.manage / users.assign_roles) cannot suspend or change roles', async () => {
    const { agent } = await loginAs(app, 'moderator');
    const target = await createUser();
    expect((await agent.patch(`/api/v1/admin/users/${target._id}`).send({ status: 'blocked' })).status).toBe(403);
    expect((await agent.patch(`/api/v1/admin/users/${target._id}`).send({ role: 'moderator' })).status).toBe(403);
  });

  it('suspend and reactivate: the account is locked out at once, then let back in; both audited', async () => {
    const { agent } = await loginAs(app, 'admin');
    const target = await createUser();
    const targetAgent = agentFor(app);
    await targetAgent.post('/api/v1/auth/login').send({ email: target.email, password: 'correct-horse-battery' });
    expect((await agent.patch(`/api/v1/admin/users/${target._id}`).send({ status: 'blocked' })).status).toBe(200);
    expect((await targetAgent.get('/api/v1/auth/me')).status).toBe(403);
    expect((await agent.patch(`/api/v1/admin/users/${target._id}`).send({ status: 'active' })).status).toBe(200);
    expect((await targetAgent.get('/api/v1/auth/me')).status).toBe(200);
    expect((await audits()).map((a) => a.action)).toEqual(['user.suspend', 'user.reactivate']);
  });
});

describe('custom roles (Super Admin)', () => {
  it('creates a role, assigns it, edits it (takes effect at once) and cannot delete it while in use', async () => {
    const { agent } = await loginAs(app, 'super_admin');
    const created = await agent.post('/api/v1/admin/roles').send({ name: 'News Desk', description: 'Writes news', permissions: ['news.manage', 'dashboard.view'] });
    expect(created.status).toBe(201);
    const { key } = created.body.data;
    expect(created.body.data).toMatchObject({ name: 'News Desk', builtIn: false, permissions: ['dashboard.view', 'news.manage'] });

    const person = await createUser();
    const pAgent = agentFor(app);
    await pAgent.post('/api/v1/auth/login').send({ email: person.email, password: 'correct-horse-battery' });
    expect((await agent.patch(`/api/v1/admin/users/${person._id}`).send({ role: key })).status).toBe(200);
    expect((await pAgent.get('/api/v1/admin/news')).status).toBe(200);

    expect((await agent.patch(`/api/v1/admin/roles/${key}`).send({ permissions: ['dashboard.view'] })).status).toBe(200);
    expect((await pAgent.get('/api/v1/admin/news')).status).toBe(403);

    const del = await agent.delete(`/api/v1/admin/roles/${key}`);
    expect(del.status).toBe(409);
    await agent.patch(`/api/v1/admin/users/${person._id}`).send({ role: 'user' });
    expect((await agent.delete(`/api/v1/admin/roles/${key}`)).status).toBe(200);

    const roles = (await agent.get('/api/v1/admin/roles')).body.data;
    expect(roles.map((r) => r.key)).not.toContain(key);
    expect((await audits()).map((a) => a.action)).toEqual(['role.create', 'user.role_change', 'role.update', 'user.role_change', 'role.delete']);
  });

  it('built-in roles cannot be edited or deleted, and only real permissions are accepted', async () => {
    const { agent } = await loginAs(app, 'super_admin');
    expect((await agent.patch('/api/v1/admin/roles/admin').send({ permissions: PERMISSIONS })).status).toBe(403);
    expect((await agent.delete('/api/v1/admin/roles/super_admin')).status).toBe(403);
    expect((await agent.post('/api/v1/admin/roles').send({ name: 'Bad', permissions: ['root.everything'] })).status).toBe(400);
    expect((await agent.post('/api/v1/admin/roles').send({ name: 'admin', permissions: [] })).status).toBe(409);
  });

  it('an admin (no roles.manage) cannot create or edit roles', async () => {
    const { agent } = await loginAs(app, 'admin');
    expect((await agent.post('/api/v1/admin/roles').send({ name: 'Mine', permissions: ['news.manage'] })).status).toBe(403);
    expect((await agent.get('/api/v1/admin/roles')).status).toBe(200); // may see them, to assign
  });
});

describe('audit log and dashboard', () => {
  it('the audit log is readable with audit.view, has no write API and holds no secrets', async () => {
    const { agent } = await loginAs(app, 'super_admin');
    const target = await createUser();
    await agent.patch(`/api/v1/admin/users/${target._id}`).send({ role: 'support' });
    const res = await agent.get('/api/v1/admin/audit');
    expect(res.status).toBe(200);
    expect(res.body.data[0]).toMatchObject({ action: 'user.role_change', result: 'success', before: { role: 'user' }, after: { role: 'support' } });
    expect(JSON.stringify(res.body)).not.toMatch(/password|hash|token/i);
    for (const method of ['post', 'patch', 'delete']) {
      expect((await agent[method]('/api/v1/admin/audit').send({})).status).toBe(404);
    }
  });

  it('the dashboard counts real records, and sign-ins stamp "last active"', async () => {
    const { agent, user } = await loginAs(app, 'admin');
    await createUser({ status: 'blocked' });
    await agent.get('/api/v1/auth/me'); // any signed-in request stamps "last active" (in the background)
    await expect.poll(async () => (await User.findById(user._id).lean()).lastActiveAt).toBeInstanceOf(Date);
    const res = await agent.get('/api/v1/admin/overview');
    expect(res.status).toBe(200);
    expect(res.body.data.counts).toMatchObject({ usersTotal: 2, usersSuspended: 1, usersActive: 1, reportsOpen: 0 });
    expect(res.body.data.trends.registrations).toHaveLength(30);
    expect(res.body.data.trends.registrations.at(-1).count).toBe(2);
  });

  it('user detail shows the account and history but never secrets', async () => {
    const { agent } = await loginAs(app, 'super_admin');
    const target = await createUser({ googleId: 'g-123' });
    await agent.patch(`/api/v1/admin/users/${target._id}`).send({ status: 'blocked' });
    const res = await agent.get(`/api/v1/admin/users/${target._id}`);
    expect(res.status).toBe(200);
    expect(res.body.data.account).toMatchObject({ id: String(target._id), status: 'blocked' });
    expect(res.body.data.history[0]).toMatchObject({ action: 'user.suspend' });
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|g-123/);
  });
});
