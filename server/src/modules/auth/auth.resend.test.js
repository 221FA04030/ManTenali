import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import request from 'supertest';
import { buildTestApp, connectTestDb, disconnectTestDb, clearTestDb, TEST_ORIGIN } from '../../tests/helpers.js';
import { createUser, TEST_PASSWORD } from '../../tests/factories.js';
import { resetEnvCache } from '../../config/env.js';
import { User } from '../users/users.model.js';
import { sendEmail } from '../../common/integrations/email.js';
import { hashLinkToken } from './auth.service.js';

// Only the Resend SDK is replaced: everything else (routes, validation, database, templates) is real.
const resend = vi.hoisted(() => ({ send: vi.fn(), keys: [] }));
vi.mock('resend', () => ({
  Resend: vi.fn(function Resend(key) {
    resend.keys.push(key);
    this.emails = { send: resend.send };
  }),
}));

const FAKE_KEY = 're_test_only_not_a_real_key_0123';
const RESEND_ENV = { RESEND_API_KEY: FAKE_KEY, EMAIL_FROM: 'onboarding@resend.dev', CLIENT_URL: 'https://manatenali.vercel.app' };
const NEW_PASSWORD = 'fresh-Mango-42';

let app;
let saved;
beforeAll(async () => {
  saved = Object.fromEntries(Object.keys(RESEND_ENV).map((k) => [k, process.env[k]]));
  Object.assign(process.env, RESEND_ENV);
  resetEnvCache();
  await connectTestDb();
  app = buildTestApp();
});
afterAll(async () => {
  for (const [k, v] of Object.entries(saved)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  resetEnvCache();
  await disconnectTestDb();
});
beforeEach(async () => {
  await clearTestDb();
  resend.send.mockReset();
  resend.send.mockResolvedValue({ data: { id: 'email-id-1' }, error: null });
});

const post = (path, body) => request(app).post(`/api/v1/auth${path}`).set('Origin', TEST_ORIGIN).send(body);
const forgot = (email) => post('/forgot-password', { email });
const sentMail = () => resend.send.mock.calls.at(-1)?.[0];
const tokenIn = (mail) => /reset-password#token=([A-Za-z0-9_-]{43})/.exec(mail?.text ?? '')?.[1];
const login = (email, password) => post('/login', { email, password });

describe('password reset email through Resend', () => {
  it('sends one email from EMAIL_FROM with a link to CLIENT_URL; only the token hash is stored', async () => {
    const user = await createUser({ email: 'reset.me@example.com', name: 'Reset Person' });
    const res = await forgot('Reset.Me@example.com');
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ requested: true });
    await vi.waitFor(() => expect(resend.send).toHaveBeenCalledTimes(1));

    expect(resend.keys.at(-1)).toBe(FAKE_KEY);
    const mail = sentMail();
    expect(mail).toMatchObject({ from: 'onboarding@resend.dev', to: ['reset.me@example.com'], subject: 'Reset Your ManaVignan Password' });
    const token = tokenIn(mail);
    expect(token).toBeTruthy();
    const link = `https://manatenali.vercel.app/reset-password#token=${token}`;
    expect(mail.html).toContain(`href="${link}"`); // the button
    expect(mail.html.split(link).length - 1).toBeGreaterThanOrEqual(2); // and the copyable fallback link
    expect(mail.html).toContain('expires in 30 minutes');
    expect(mail.html).toContain('If you didn&#39;t ask for this, you can ignore this email.');
    expect(mail.text).toContain(link);

    const stored = await User.findById(user._id).select('+passwordReset').lean();
    expect(stored.passwordReset.tokenHash).toBe(hashLinkToken(token));
    expect(JSON.stringify(stored)).not.toContain(token);
    const minutesLeft = (stored.passwordReset.expiresAt - Date.now()) / 60_000;
    expect(minutesLeft).toBeGreaterThan(29);
    expect(minutesLeft).toBeLessThanOrEqual(30);
    // The API answer never carries the token.
    expect(JSON.stringify(res.body)).not.toContain(token);
  });

  it('a valid link sets the new password once; reuse is refused; old password stops working', async () => {
    const user = await createUser({ email: 'once@example.com' });
    await forgot(user.email);
    await vi.waitFor(() => expect(resend.send).toHaveBeenCalled());
    const token = tokenIn(sentMail());

    expect((await post('/reset-password/check', { token })).body.data).toEqual({ valid: true });
    const reset = await post('/reset-password', { token, password: NEW_PASSWORD });
    expect(reset.status).toBe(200);
    expect(reset.body.data).toEqual({ reset: true });

    expect((await login(user.email, NEW_PASSWORD)).status).toBe(200);
    expect((await login(user.email, TEST_PASSWORD)).status).toBe(401);

    const again = await post('/reset-password', { token, password: 'another-Pass-77' });
    expect(again.status).toBe(400);
    expect(again.body.error.details).toEqual([{ field: 'body.token', message: 'invalid_or_expired' }]);
    expect((await post('/reset-password/check', { token })).body.data).toEqual({ valid: false });
    // The "password changed" notice goes out through Resend too.
    await vi.waitFor(() => expect(resend.send.mock.calls.some(([m]) => /password was changed/i.test(m.subject))).toBe(true));
  });

  it('refuses an expired link and keeps the old password', async () => {
    const user = await createUser({ email: 'late@example.com' });
    await forgot(user.email);
    await vi.waitFor(() => expect(resend.send).toHaveBeenCalled());
    const token = tokenIn(sentMail());
    await User.updateOne({ _id: user._id }, { $set: { 'passwordReset.expiresAt': new Date(Date.now() - 1000) } });

    const res = await post('/reset-password', { token, password: NEW_PASSWORD });
    expect(res.status).toBe(400);
    expect((await login(user.email, TEST_PASSWORD)).status).toBe(200);
  });

  it('a new request replaces the earlier link, which stops working', async () => {
    const user = await createUser({ email: 'twice@example.com' });
    await forgot(user.email);
    await vi.waitFor(() => expect(resend.send).toHaveBeenCalledTimes(1));
    const first = tokenIn(sentMail());
    // Past the 60 s cooldown.
    await User.updateOne({ _id: user._id }, { $set: { 'passwordReset.sentAt': new Date(Date.now() - 61_000) } });
    await forgot(user.email);
    await vi.waitFor(() => expect(resend.send).toHaveBeenCalledTimes(2));
    const second = tokenIn(sentMail());
    expect(second).not.toBe(first);

    expect((await post('/reset-password', { token: first, password: NEW_PASSWORD })).status).toBe(400);
    expect((await post('/reset-password', { token: second, password: NEW_PASSWORD })).status).toBe(200);
  });

  it('when Resend refuses the email: same answer, no unusable link left, and asking again works at once', async () => {
    const user = await createUser({ email: 'refused@example.com' });
    resend.send.mockResolvedValueOnce({
      data: null,
      error: { name: 'validation_error', statusCode: 403, message: 'You can only send testing emails to your own email address (owner@example.com).' },
    });
    const res = await forgot(user.email);
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ requested: true });
    await vi.waitFor(async () => expect((await User.findById(user._id).select('+passwordReset').lean()).passwordReset).toBeUndefined());

    // No 60 s wait: the failed attempt did not count.
    await forgot(user.email);
    await vi.waitFor(() => expect(resend.send).toHaveBeenCalledTimes(2));
    const token = tokenIn(sentMail());
    expect((await post('/reset-password', { token, password: NEW_PASSWORD })).status).toBe(200);
  });

  it('when Resend cannot be reached at all: same answer and the link is removed', async () => {
    const user = await createUser({ email: 'offline@example.com' });
    resend.send.mockRejectedValueOnce(Object.assign(new Error('fetch failed'), { name: 'TypeError' }));
    expect((await forgot(user.email)).body.data).toEqual({ requested: true });
    await vi.waitFor(async () => expect((await User.findById(user._id).select('+passwordReset').lean()).passwordReset).toBeUndefined());
  });

  it('an unknown or blocked address gets the same answer and no email', async () => {
    await createUser({ email: 'blocked@example.com', status: 'blocked' });
    const unknown = await forgot('nobody@example.com');
    const blocked = await forgot('blocked@example.com');
    expect(unknown.status).toBe(200);
    expect(blocked.body).toEqual(unknown.body);
    await new Promise((r) => setTimeout(r, 50));
    expect(resend.send).not.toHaveBeenCalled();
  });

  it('validates the email before doing anything', async () => {
    const res = await forgot('not-an-email');
    expect(res.status).toBe(400);
    expect(resend.send).not.toHaveBeenCalled();
  });
});

describe('sendEmail with Resend: results and logs', () => {
  const fakeLog = () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() });
  const message = { to: 'person@example.com', subject: 'S', html: '<p>secret link</p>', text: 'secret link', kind: 'password_reset' };

  it('accepted: returns the Resend id and logs it, never the body or the key', async () => {
    const log = fakeLog();
    expect(await sendEmail(message, log)).toEqual({ accepted: true, id: 'email-id-1' });
    const logged = JSON.stringify(log.info.mock.calls);
    expect(logged).toContain('email-id-1');
    expect(logged).toContain('p***@example.com');
    expect(logged).not.toMatch(/secret link|person@example\.com|re_test_only/);
  });

  it('refused: says so, logs the error name, status and masked detail, never the key', async () => {
    resend.send.mockResolvedValueOnce({
      data: null,
      error: { name: 'invalid_from_address', statusCode: 422, message: 'Invalid `from` field: owner@example.com' },
    });
    const log = fakeLog();
    expect(await sendEmail(message, log)).toEqual({ accepted: false, reason: 'failed' });
    const [fields, text] = log.error.mock.calls[0];
    expect(text).toBe('email refused by the provider');
    expect(fields).toMatchObject({ provider: 'resend', error: 'invalid_from_address', statusCode: 422, kind: 'password_reset' });
    expect(fields.detail).toContain('o***@example.com');
    expect(JSON.stringify(log.error.mock.calls)).not.toMatch(/owner@example\.com|person@example\.com|re_test_only|secret link/);
  });

  it('a thrown error (network) is caught and reported as failed', async () => {
    resend.send.mockRejectedValueOnce(new Error('socket hang up'));
    const log = fakeLog();
    expect(await sendEmail(message, log)).toEqual({ accepted: false, reason: 'failed' });
    expect(log.error).toHaveBeenCalledWith(expect.objectContaining({ provider: 'resend', error: 'Error' }), 'email delivery failed');
  });
});
