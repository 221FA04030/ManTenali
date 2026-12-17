import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import express from 'express';
import cookieParser from 'cookie-parser';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { buildTestApp, connectTestDb, disconnectTestDb, clearTestDb, TEST_ORIGIN } from '../../tests/helpers.js';
import { createUser, TEST_PASSWORD } from '../../tests/factories.js';
import { User } from '../users/users.model.js';
import { testOutbox } from '../../common/integrations/email.js';
import { errorHandler } from '../../common/middleware/errorHandler.js';
import { buildAuthRoutes } from './auth.routes.js';

vi.mock('../../common/integrations/googleAuth.js', () => ({ verifyGoogleIdToken: vi.fn() }));
const { verifyGoogleIdToken } = await import('../../common/integrations/googleAuth.js');

let app;
beforeAll(async () => {
  await connectTestDb();
  app = buildTestApp();
});
afterAll(disconnectTestDb);
beforeEach(async () => {
  await clearTestDb();
  testOutbox.clear();
  verifyGoogleIdToken.mockReset();
});

const post = (agent, path, body) => agent.post(`/api/v1/auth${path}`).set('Origin', TEST_ORIGIN).send(body);
const sessionCookie = (res) => (res.headers['set-cookie'] ?? []).find((c) => c.startsWith('mt_session='));
const tokenOf = (cookie) => /^mt_session=([^;]+)/.exec(cookie)?.[1];
const lifetimeHours = (cookie) => {
  const { iat, exp } = jwt.decode(tokenOf(cookie));
  return (exp - iat) / 3600;
};

describe('Terms of Use and Privacy Policy at sign-up', () => {
  const body = { name: 'Terms Person', email: 'terms@example.com', password: 'longpassword1' };

  it('refuses a sign-up that has not accepted them, and creates nothing', async () => {
    for (const extra of [{}, { acceptTerms: false }, { acceptTerms: 'yes' }]) {
      const res = await post(request(app), '/register', { ...body, ...extra });
      expect(res.status).toBe(400);
      expect(res.body.error.details.map((d) => d.field)).toContain('body.acceptTerms');
    }
    expect(await User.countDocuments()).toBe(0);
  });

  it('records when they were accepted', async () => {
    const res = await post(request(app), '/register', { ...body, acceptTerms: true });
    expect(res.status).toBe(201);
    const stored = await User.findOne({ email: 'terms@example.com' }).lean();
    expect(stored.termsAcceptedAt).toBeInstanceOf(Date);
  });
});

describe('Remember me', () => {
  it('ticked (or not sent): a persistent cookie with the full session length', async () => {
    const user = await createUser();
    for (const extra of [{}, { remember: true }]) {
      const cookie = sessionCookie(await post(request(app), '/login', { email: user.email, password: TEST_PASSWORD, ...extra }));
      expect(cookie).toMatch(/Max-Age=\d+/i);
      expect(lifetimeHours(cookie)).toBe(7 * 24);
    }
  });

  it('unticked: a browser-session cookie (no Max-Age or Expires) whose token lasts at most 12 hours', async () => {
    const user = await createUser();
    const res = await post(request(app), '/login', { email: user.email, password: TEST_PASSWORD, remember: false });
    expect(res.status).toBe(200);
    const cookie = sessionCookie(res);
    expect(cookie).not.toMatch(/Max-Age|Expires/i);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(lifetimeHours(cookie)).toBe(12);
  });

  it('applies to Google sign-in too', async () => {
    verifyGoogleIdToken.mockResolvedValue({ googleId: 'g-rem', email: 'rem@gmail.com', emailVerified: true, name: 'Rem' });
    const res = await post(request(app), '/google', { idToken: 'x'.repeat(40), remember: false });
    expect(sessionCookie(res)).not.toMatch(/Max-Age/i);
  });
});

describe('Logout and session invalidation', () => {
  async function signedIn(user) {
    const agent = request.agent(app);
    expect((await post(agent, '/login', { email: user.email, password: TEST_PASSWORD })).status).toBe(200);
    return agent;
  }

  it('logout clears the cookie with the same security attributes', async () => {
    const agent = await signedIn(await createUser());
    const res = await post(agent, '/logout');
    expect(res.status).toBe(200);
    expect(sessionCookie(res)).toMatch(/mt_session=;.*Expires=Thu, 01 Jan 1970/i);
    // The cookie is gone, so the app is told nobody is signed in.
    expect((await agent.get('/api/v1/auth/me')).body).toEqual({ success: true, data: null });
  });

  it('"sign out of all devices" ends every session, including ones on other devices', async () => {
    const user = await createUser();
    const phone = await signedIn(user);
    const laptop = await signedIn(user);
    // A copy of the laptop's token, as a thief would hold it.
    const stolen = tokenOf(sessionCookie(await post(request(app), '/login', { email: user.email, password: TEST_PASSWORD })));

    const res = await post(phone, '/logout-all');
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ loggedOut: true, everywhere: true });

    // This device's cookie was cleared; the other devices still send theirs and are refused.
    expect((await phone.get('/api/v1/auth/me')).body).toEqual({ success: true, data: null });
    expect((await laptop.get('/api/v1/auth/me')).status).toBe(401);
    expect((await request(app).get('/api/v1/auth/me').set('Cookie', `mt_session=${stolen}`)).status).toBe(401);
    // Signing in again works as normal.
    expect((await (await signedIn(user)).get('/api/v1/auth/me')).status).toBe(200);
  });

  it('"sign out of all devices" needs a session', async () => {
    expect((await post(request(app), '/logout-all')).status).toBe(401);
  });
});

describe('Unauthorized API access', () => {
  it('protected routes refuse requests without a valid session', async () => {
    const forged = jwt.sign({ sub: '64b000000000000000000000', role: 'super_admin', sv: 0 }, 'not-the-real-secret-not-the-real-secret');
    for (const cookie of [undefined, `mt_session=${forged}`, 'mt_session=garbage']) {
      const me = request(app).get('/api/v1/auth/me');
      const patch = request(app).patch('/api/v1/users/me').set('Origin', TEST_ORIGIN).send({ language: 'te' });
      if (cookie) {
        me.set('Cookie', cookie);
        patch.set('Cookie', cookie);
      }
      // No cookie: /auth/me answers "nobody" (no identity); any cookie that is not valid: 401.
      if (cookie) expect((await me).status).toBe(401);
      else expect((await me).body).toEqual({ success: true, data: null });
      expect((await patch).status).toBe(401);
    }
  });

  it('refuses state-changing requests from another site (CSRF)', async () => {
    const user = await createUser();
    const agent = request.agent(app);
    await post(agent, '/login', { email: user.email, password: TEST_PASSWORD });
    const res = await agent.post('/api/v1/auth/logout-all').set('Origin', 'https://evil.example');
    expect(res.status).toBe(403);
    expect((await agent.get('/api/v1/auth/me')).status).toBe(200);
  });

  it('never returns the password hash, Google id or link tokens', async () => {
    const user = await createUser();
    const res = await post(request(app), '/login', { email: user.email, password: TEST_PASSWORD });
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|googleId|tokenHash|\$2b\$/);
  });
});

describe('Google sign-in emails', () => {
  it('a first Google sign-in creates a verified account and sends one welcome email; later sign-ins send none', async () => {
    verifyGoogleIdToken.mockResolvedValue({ googleId: 'g-new', email: 'welcome@gmail.com', emailVerified: true, name: 'Welcome Person' });
    const first = await post(request(app), '/google', { idToken: 'x'.repeat(40) });
    expect(first.status).toBe(200);
    expect(first.body.data).toMatchObject({ emailVerified: true, hasGoogle: true, hasPassword: false });
    await vi.waitFor(() => expect(testOutbox.all()).toHaveLength(1));
    const mail = testOutbox.last('welcome@gmail.com');
    expect(mail.kind).toBe('welcome');
    expect(mail.subject).toMatch(/Welcome/);
    expect(mail.text).toContain('Welcome Person');
    expect((await User.findOne({ googleId: 'g-new' }).lean()).termsAcceptedAt).toBeInstanceOf(Date);

    await post(request(app), '/google', { idToken: 'x'.repeat(40) });
    await new Promise((r) => setTimeout(r, 50));
    expect(testOutbox.all()).toHaveLength(1);
  });

  it('linking Google to an existing account sends no welcome email', async () => {
    await createUser({ email: 'existing@example.com' });
    verifyGoogleIdToken.mockResolvedValue({ googleId: 'g-link', email: 'existing@example.com', emailVerified: true, name: 'E' });
    expect((await post(request(app), '/google', { idToken: 'x'.repeat(40) })).status).toBe(200);
    await new Promise((r) => setTimeout(r, 50));
    expect(testOutbox.all()).toHaveLength(0);
  });

  it('a Google email that Google has not verified is never used to link or create a login email', async () => {
    const owner = await createUser({ email: 'victim@example.com' });
    verifyGoogleIdToken.mockResolvedValue({ googleId: 'g-attacker', email: 'victim@example.com', emailVerified: false, name: 'X' });
    const res = await post(request(app), '/google', { idToken: 'x'.repeat(40) });
    expect(res.body.data.id).not.toBe(String(owner._id));
    expect(res.body.data.email).toBeNull();
    expect((await User.findById(owner._id).lean()).googleId).toBeUndefined();
  });
});

describe('Rate limiting and brute-force protection (production limits)', () => {
  // The auth routes on their own, with the limits used in production (tests normally relax them).
  const strictApp = () => {
    const a = express();
    a.use(express.json());
    a.use(cookieParser());
    a.use('/auth', buildAuthRoutes({ realLimits: true }));
    a.use(errorHandler);
    return a;
  };

  it('locks an account after 10 wrong passwords in 15 minutes, even for the right password', async () => {
    const user = await createUser();
    const a = strictApp();
    for (let i = 0; i < 10; i += 1) {
      expect((await request(a).post('/auth/login').send({ email: user.email, password: `wrong-${i}` })).status).toBe(401);
    }
    const locked = await request(a).post('/auth/login').send({ email: user.email, password: TEST_PASSWORD });
    expect(locked.status).toBe(429);
    expect(locked.body.error.code).toBe('RATE_LIMITED');
    // Another account on the same network is not affected.
    const other = await createUser();
    expect((await request(a).post('/auth/login').send({ email: other.email, password: TEST_PASSWORD })).status).toBe(200);
  });

  it('correct sign-ins never count towards the lock', async () => {
    const user = await createUser();
    const a = strictApp();
    for (let i = 0; i < 15; i += 1) {
      expect((await request(a).post('/auth/login').send({ email: user.email, password: TEST_PASSWORD })).status).toBe(200);
    }
  });

  it('allows at most 5 password-reset emails an hour per address, with the same answer every time', async () => {
    await createUser({ email: 'flood@example.com' });
    const a = strictApp();
    for (let i = 0; i < 5; i += 1) {
      const res = await request(a).post('/auth/forgot-password').send({ email: 'flood@example.com' });
      expect(res.status).toBe(200);
      expect(res.body.data).toEqual({ requested: true });
    }
    expect((await request(a).post('/auth/forgot-password').send({ email: 'flood@example.com' })).status).toBe(429);
    // The 60 s cooldown means only one email actually went out.
    await new Promise((r) => setTimeout(r, 50));
    expect(testOutbox.all().filter((m) => m.kind === 'password_reset')).toHaveLength(1);
  });
});
