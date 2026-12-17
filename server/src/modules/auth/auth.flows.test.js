import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import request from 'supertest';
import { buildTestApp, connectTestDb, disconnectTestDb, clearTestDb, TEST_ORIGIN } from '../../tests/helpers.js';
import { createUser, TEST_PASSWORD } from '../../tests/factories.js';
import { User } from '../users/users.model.js';
import { testOutbox } from '../../common/integrations/email.js';
import { hashLinkToken } from './auth.service.js';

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
  vi.useRealTimers();
});

const NEW_PASSWORD = 'fresh-Mango-42';
const post = (agent, path, body) => agent.post(`/api/v1/auth${path}`).set('Origin', TEST_ORIGIN).send(body);
/** A route only confirmed accounts may use. */
const protectedCall = (agent) => agent.patch('/api/v1/users/me').set('Origin', TEST_ORIGIN).send({ language: 'te' });
const tokenIn = (message) => /#token=([A-Za-z0-9_-]{43})/.exec(message?.text ?? '')?.[1];

async function signUp(email = 'new@example.com', extra = {}) {
  const agent = request.agent(app);
  const res = await post(agent, '/register', { name: 'New Person', email, password: 'longpassword1', acceptTerms: true, ...extra });
  return { agent, res };
}

describe('email verification at sign-up', () => {
  it('a new account starts unconfirmed, gets one email with a one-time link, and can only reach the confirm screen', async () => {
    const { agent, res } = await signUp();
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ emailVerified: false, verificationEmailSent: true });

    const mails = testOutbox.all();
    expect(mails).toHaveLength(1);
    expect(mails[0]).toMatchObject({ to: 'new@example.com', kind: 'verify_email' });
    expect(mails[0].text).toMatch(/http:\/\/localhost:5173\/verify-email#token=/);
    expect(mails[0].html).toMatch(/Confirm my email/);

    // Only the hash is stored, never the token itself.
    const token = tokenIn(mails[0]);
    const stored = await User.findOne({ email: 'new@example.com' }).select('+emailVerification').lean();
    expect(stored.emailVerification.tokenHash).toBe(hashLinkToken(token));
    expect(JSON.stringify(stored)).not.toContain(token);

    expect((await agent.get('/api/v1/auth/me')).body.data.emailVerified).toBe(false);
    const blocked = await protectedCall(agent);
    expect(blocked.status).toBe(403);
    expect(blocked.body.error.code).toBe('EMAIL_NOT_VERIFIED');
  });

  it('the link confirms the email (no session needed), after which the account works; using it again fails', async () => {
    const { agent } = await signUp();
    const token = tokenIn(testOutbox.last());

    const other = request.agent(app); // e.g. opened on another device
    const ok = await post(other, '/verify-email', { token });
    expect(ok.status).toBe(200);
    expect(ok.body.data).toEqual({ verified: true });

    expect((await agent.get('/api/v1/auth/me')).body.data.emailVerified).toBe(true);
    expect((await protectedCall(agent)).status).toBe(200);

    const again = await post(other, '/verify-email', { token });
    expect(again.status).toBe(400);
    expect(again.body.error.details[0].message).toBe('invalid_or_expired');
  });

  it('two clicks at the same moment confirm once: one succeeds, one is refused', async () => {
    await signUp();
    const token = tokenIn(testOutbox.last());
    const results = await Promise.all([post(request(app), '/verify-email', { token }), post(request(app), '/verify-email', { token })]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 400]);
  });

  it('an expired link is refused and leaves the account unconfirmed', async () => {
    await signUp();
    const token = tokenIn(testOutbox.last());
    await User.updateOne({ email: 'new@example.com' }, { $set: { 'emailVerification.expiresAt': new Date(Date.now() - 1000) } });
    expect((await post(request(app), '/verify-email', { token })).status).toBe(400);
    expect((await User.findOne({ email: 'new@example.com' }).lean()).emailVerified).toBe(false);
  });

  it('malformed or made-up tokens are refused', async () => {
    expect((await post(request(app), '/verify-email', { token: 'short' })).status).toBe(400);
    expect((await post(request(app), '/verify-email', { token: 'A'.repeat(43) })).status).toBe(400);
    expect((await post(request(app), '/verify-email', { token: { $ne: null } })).status).toBe(400);
    expect((await post(request(app), '/verify-email', {})).status).toBe(400);
  });

  it('resend: a new link replaces the old one, with a 60 s cooldown and a clear wait time', async () => {
    const { agent } = await signUp();
    const first = tokenIn(testOutbox.last());

    const tooSoon = await post(agent, '/resend-verification', {});
    expect(tooSoon.status).toBe(429);
    expect(Number(tooSoon.body.error.details[0].message)).toBeGreaterThan(50);
    expect(testOutbox.all()).toHaveLength(1);

    await User.updateOne({ email: 'new@example.com' }, { $set: { 'emailVerification.sentAt': new Date(Date.now() - 61_000) } });
    const res = await post(agent, '/resend-verification', {});
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ emailSent: true, retryAfter: 60 });
    const second = tokenIn(testOutbox.last());
    expect(second).not.toBe(first);

    expect((await post(request(app), '/verify-email', { token: first })).status).toBe(400); // superseded
    expect((await post(request(app), '/verify-email', { token: second })).status).toBe(200);
    expect((await post(agent, '/resend-verification', {})).body.data).toMatchObject({ alreadyVerified: true, emailSent: false });
  });

  it('resend needs a session', async () => {
    expect((await post(request(app), '/resend-verification', {})).status).toBe(401);
  });

  it('the verification email follows the sign-up language', async () => {
    await signUp('telugu@example.com', { language: 'te' });
    expect(testOutbox.last().subject).toMatch(/నిర్ధారించండి/);
  });

  it('accounts created before verification existed keep working (grandfathered)', async () => {
    const user = await createUser({ email: 'old@example.com' }); // no emailVerified field
    expect(user.emailVerified).toBeUndefined();
    const agent = request.agent(app);
    await post(agent, '/login', { email: 'old@example.com', password: TEST_PASSWORD });
    expect((await agent.get('/api/v1/auth/me')).body.data.emailVerified).toBe(true);
    expect((await protectedCall(agent)).status).toBe(200);
  });

  it('an unconfirmed account can sign in and out, but nothing else; blocked accounts still cannot sign in', async () => {
    await signUp();
    const agent = request.agent(app);
    expect((await post(agent, '/login', { email: 'new@example.com', password: 'longpassword1' })).status).toBe(200);
    expect((await protectedCall(agent)).status).toBe(403);
    expect((await post(agent, '/logout', {})).status).toBe(200);

    await User.updateOne({ email: 'new@example.com' }, { $set: { status: 'blocked' } });
    expect((await post(request(app), '/login', { email: 'new@example.com', password: 'longpassword1' })).status).toBe(403);
  });

  it('new passwords must have a letter and a number and not be a common one', async () => {
    for (const password of ['abcdefgh', '12345678', 'Password123', 'short1']) {
      const res = await post(request(app), '/register', { name: 'Weak Pass', email: `w${password}@example.com`, password });
      expect(res.status, password).toBe(400);
    }
    expect(testOutbox.all()).toHaveLength(0);
  });
});

describe('forgot and reset password', () => {
  const ask = (email) => post(request(app), '/forgot-password', { email });

  it('answers the same for known and unknown addresses; only a real, active account gets an email', async () => {
    await createUser({ email: 'known@example.com' });
    await createUser({ email: 'blocked@example.com', status: 'blocked' });
    const known = await ask('Known@Example.com');
    const unknown = await ask('nobody@example.com');
    const blocked = await ask('blocked@example.com');
    for (const r of [known, unknown, blocked]) {
      expect(r.status).toBe(200);
      expect(r.body).toEqual(known.body);
    }
    await vi.waitFor(() => expect(testOutbox.all()).toHaveLength(1));
    expect(testOutbox.last()).toMatchObject({ to: 'known@example.com', kind: 'password_reset' });
    expect(testOutbox.last().text).toMatch(/\/reset-password#token=/);
    expect(testOutbox.last().text).toMatch(/30 minutes/);
  });

  it('rejects a malformed email address', async () => {
    expect((await ask('not-an-email')).status).toBe(400);
  });

  it('a second request within 60 s sends nothing more (same answer)', async () => {
    await createUser({ email: 'known@example.com' });
    await ask('known@example.com');
    const again = await ask('known@example.com');
    expect(again.status).toBe(200);
    await new Promise((r) => setTimeout(r, 50));
    expect(testOutbox.all()).toHaveLength(1);
  });

  it('full reset: link checks out, new password works, old one does not, every session is ended, a notice is emailed', async () => {
    await createUser({ email: 'known@example.com' });
    const oldSession = request.agent(app);
    await post(oldSession, '/login', { email: 'known@example.com', password: TEST_PASSWORD });
    expect((await protectedCall(oldSession)).status).toBe(200);

    await ask('known@example.com');
    await vi.waitFor(() => expect(testOutbox.all()).toHaveLength(1));
    const token = tokenIn(testOutbox.last());

    expect((await post(request(app), '/reset-password/check', { token })).body.data).toEqual({ valid: true });
    const browser = request.agent(app);
    const res = await post(browser, '/reset-password', { token, password: NEW_PASSWORD });
    expect(res.status).toBe(200);
    expect(res.headers['set-cookie'].join(';')).toMatch(/mt_session=;/); // this browser signed out too

    expect((await protectedCall(oldSession)).status).toBe(401); // signed out everywhere
    expect((await post(request(app), '/login', { email: 'known@example.com', password: TEST_PASSWORD })).status).toBe(401);
    expect((await post(request(app), '/login', { email: 'known@example.com', password: NEW_PASSWORD })).status).toBe(200);

    const stored = await User.findOne({ email: 'known@example.com' }).select('+passwordReset +passwordHash').lean();
    expect(stored.passwordReset).toBeUndefined();
    expect(stored.passwordHash).not.toContain(NEW_PASSWORD);
    expect(stored.passwordChangedAt).toBeInstanceOf(Date);
    expect(stored.sessionVersion).toBe(1);

    await vi.waitFor(() => expect(testOutbox.last()?.kind).toBe('password_changed'));
    expect(testOutbox.last().text).not.toMatch(/token=/);

    // The link is used up.
    expect((await post(request(app), '/reset-password', { token, password: 'another-Pass-7' })).status).toBe(400);
    expect((await post(request(app), '/reset-password/check', { token })).body.data).toEqual({ valid: false });
  });

  it('expired, malformed and weak-password requests are refused without using the link', async () => {
    await createUser({ email: 'known@example.com' });
    await ask('known@example.com');
    await vi.waitFor(() => expect(testOutbox.all()).toHaveLength(1));
    const token = tokenIn(testOutbox.last());

    expect((await post(request(app), '/reset-password', { token, password: 'weakweak' })).status).toBe(400);
    expect((await post(request(app), '/reset-password', { token: 'x', password: NEW_PASSWORD })).status).toBe(400);
    expect((await post(request(app), '/reset-password', { token: 'B'.repeat(43), password: NEW_PASSWORD })).status).toBe(400);
    expect((await post(request(app), '/reset-password/check', { token })).body.data.valid).toBe(true); // still usable

    await User.updateOne({ email: 'known@example.com' }, { $set: { 'passwordReset.expiresAt': new Date(Date.now() - 1000) } });
    expect((await post(request(app), '/reset-password', { token, password: NEW_PASSWORD })).status).toBe(400);
    expect((await post(request(app), '/login', { email: 'known@example.com', password: TEST_PASSWORD })).status).toBe(200);
  });

  it('a newer reset email replaces the earlier link', async () => {
    await createUser({ email: 'known@example.com' });
    await ask('known@example.com');
    await vi.waitFor(() => expect(testOutbox.all()).toHaveLength(1));
    const first = tokenIn(testOutbox.last());
    await User.updateOne({ email: 'known@example.com' }, { $set: { 'passwordReset.sentAt': new Date(Date.now() - 61_000) } });
    await ask('known@example.com');
    await vi.waitFor(() => expect(testOutbox.all()).toHaveLength(2));
    expect((await post(request(app), '/reset-password', { token: first, password: NEW_PASSWORD })).status).toBe(400);
    expect((await post(request(app), '/reset-password', { token: tokenIn(testOutbox.last()), password: NEW_PASSWORD })).status).toBe(200);
  });

  it('resetting also confirms an unconfirmed email (the person proved they read the inbox)', async () => {
    await signUp('pending@example.com');
    testOutbox.clear();
    await ask('pending@example.com');
    await vi.waitFor(() => expect(testOutbox.all()).toHaveLength(1));
    await post(request(app), '/reset-password', { token: tokenIn(testOutbox.last()), password: NEW_PASSWORD });
    expect((await User.findOne({ email: 'pending@example.com' }).lean()).emailVerified).toBe(true);
  });

  it('a reset never unblocks an account', async () => {
    await createUser({ email: 'known@example.com' });
    await ask('known@example.com');
    await vi.waitFor(() => expect(testOutbox.all()).toHaveLength(1));
    await User.updateOne({ email: 'known@example.com' }, { $set: { status: 'blocked' } });
    await post(request(app), '/reset-password', { token: tokenIn(testOutbox.last()), password: NEW_PASSWORD });
    expect((await post(request(app), '/login', { email: 'known@example.com', password: NEW_PASSWORD })).status).toBe(403);
  });
});

describe('Google sign-in and account linking', () => {
  const google = (agent = request.agent(app)) => post(agent, '/google', { idToken: 'x'.repeat(40) });
  const identity = (o = {}) => ({ googleId: 'g-123', email: 'person@gmail.com', emailVerified: true, name: 'Google Person', ...o });

  it('a new Google user is created already confirmed and can use the app', async () => {
    verifyGoogleIdToken.mockResolvedValueOnce(identity());
    const agent = request.agent(app);
    const res = await google(agent);
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ emailVerified: true, hasGoogle: true, hasPassword: false });
    expect((await protectedCall(agent)).status).toBe(200);
    expect(await User.countDocuments()).toBe(1);
  });

  it('the same Google account signs in to the same user, again and again (no duplicates)', async () => {
    verifyGoogleIdToken.mockResolvedValue(identity());
    await google();
    await google();
    expect(await User.countDocuments()).toBe(1);
    verifyGoogleIdToken.mockReset();
  });

  it('links to a confirmed email/password account and keeps its password, role and data', async () => {
    const user = await createUser({ email: 'person@gmail.com', role: 'owner' });
    verifyGoogleIdToken.mockResolvedValueOnce(identity());
    const res = await google();
    expect(res.body.data).toMatchObject({ id: String(user._id), role: 'owner', hasPassword: true, hasGoogle: true });
    expect((await post(request(app), '/login', { email: 'person@gmail.com', password: TEST_PASSWORD })).status).toBe(200);
  });

  it('pre-hijack protection: an UNconfirmed account with that email loses the unproven password and its sessions', async () => {
    const { agent: squatter } = await signUp('person@gmail.com'); // someone else typed this address
    verifyGoogleIdToken.mockResolvedValueOnce(identity());
    const res = await google();
    expect(res.body.data).toMatchObject({ emailVerified: true, hasPassword: false });
    expect((await squatter.get('/api/v1/auth/me')).status).toBe(401);
    expect((await post(request(app), '/login', { email: 'person@gmail.com', password: 'longpassword1' })).status).toBe(401);
  });

  it('never links on an unverified Google email', async () => {
    await createUser({ email: 'person@gmail.com' });
    verifyGoogleIdToken.mockResolvedValueOnce(identity({ emailVerified: false }));
    const res = await google();
    expect(res.status).toBe(200);
    expect(await User.countDocuments()).toBe(2);
    expect((await User.findOne({ googleId: 'g-123' }).lean()).email).toBeUndefined();
  });

  it('a blocked account stays blocked through Google', async () => {
    await createUser({ email: 'person@gmail.com', status: 'blocked' });
    verifyGoogleIdToken.mockResolvedValueOnce(identity());
    expect((await google()).status).toBe(403);
  });

  it('an email already linked to another Google account is refused', async () => {
    await createUser({ email: 'person@gmail.com', googleId: 'g-other' });
    verifyGoogleIdToken.mockResolvedValueOnce(identity());
    expect((await google()).status).toBe(409);
  });

  it('a token Google does not accept is refused with 401', async () => {
    const { AppError } = await import('../../common/errors/index.js');
    verifyGoogleIdToken.mockRejectedValueOnce(AppError.unauthenticated('Google sign-in could not be verified.'));
    expect((await google()).status).toBe(401);
  });
});
