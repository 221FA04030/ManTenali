import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import request from 'supertest';
import { buildTestApp, connectTestDb, disconnectTestDb, clearTestDb, TEST_ORIGIN } from '../../tests/helpers.js';
import { createUser, TEST_PASSWORD } from '../../tests/factories.js';
import { resetEnvCache } from '../../config/env.js';
import { User } from '../users/users.model.js';
import { sendEmail, checkEmailSetup, senderDomain } from '../../common/integrations/email.js';
import { loadEnv } from '../../config/env.js';
import { hashLinkToken, forgotPassword } from './auth.service.js';

// Only the Resend SDK is replaced: everything else (routes, validation, database, templates) is real.
const resend = vi.hoisted(() => ({ send: vi.fn(), list: vi.fn(), keys: [] }));
vi.mock('resend', () => ({
  Resend: vi.fn(function Resend(key) {
    resend.keys.push(key);
    this.emails = { send: resend.send };
    this.domains = { list: resend.list };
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
    expect(mail.html).toContain('expires in 15 minutes');
    expect(mail.html).toContain('If you didn&#39;t ask for this, you can ignore this email.');
    expect(mail.text).toContain(link);

    const stored = await User.findById(user._id).select('+passwordReset').lean();
    expect(stored.passwordReset.tokenHash).toBe(hashLinkToken(token));
    expect(JSON.stringify(stored)).not.toContain(token);
    const minutesLeft = (stored.passwordReset.expiresAt - Date.now()) / 60_000;
    expect(minutesLeft).toBeGreaterThan(14);
    expect(minutesLeft).toBeLessThanOrEqual(15);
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

describe('[FORGOT_PASSWORD] logs and failures', () => {
  const fakeLog = () => {
    const lines = [];
    const at = (level) => (fields, msg) => lines.push({ level, msg: typeof fields === 'string' ? fields : msg, fields: typeof fields === 'string' ? {} : fields });
    return { lines, info: at('info'), warn: at('warn'), error: at('error') };
  };
  const msgs = (log) => log.lines.map((l) => l.msg);

  it('logs every step up to the Resend email id, never the token or the full address', async () => {
    await createUser({ email: 'steps@example.com' });
    const log = fakeLog();
    await forgotPassword({ email: 'steps@example.com' }, log);
    await vi.waitFor(() => expect(msgs(log)).toContain('[FORGOT_PASSWORD] Resend accepted email: email-id-1'));
    expect(msgs(log).filter((m) => m.startsWith('[FORGOT_PASSWORD]'))).toEqual([
      '[FORGOT_PASSWORD] Request received',
      '[FORGOT_PASSWORD] Email validation completed',
      '[FORGOT_PASSWORD] Reset token generated',
      '[FORGOT_PASSWORD] Reset token stored',
      '[FORGOT_PASSWORD] Sending email through Resend',
      '[FORGOT_PASSWORD] Resend accepted email: email-id-1',
    ]);
    const token = tokenIn(sentMail());
    const all = JSON.stringify(log.lines);
    expect(all).not.toContain(token);
    expect(all).not.toContain('steps@example.com');
    expect(all).toContain('s***@example.com');
  });

  it('says in the log why nothing was sent: no account, or a link sent less than a minute ago', async () => {
    const none = fakeLog();
    await forgotPassword({ email: 'ghost@example.com' }, none);
    expect(msgs(none)).toContain('[FORGOT_PASSWORD] No email sent: no account uses this address');

    await createUser({ email: 'quick@example.com' });
    await forgotPassword({ email: 'quick@example.com' }, fakeLog());
    const again = fakeLog();
    await forgotPassword({ email: 'quick@example.com' }, again);
    expect(msgs(again)).toContain('[FORGOT_PASSWORD] No email sent: a link was sent less than a minute ago');
  });

  it('a Resend refusal is logged with its name, status and detail, then the link is removed', async () => {
    await createUser({ email: 'refused.log@example.com' });
    resend.send.mockResolvedValueOnce({ data: null, error: { name: 'validation_error', statusCode: 403, message: 'You can only send testing emails to your own email address (me@example.com).' } });
    const log = fakeLog();
    await forgotPassword({ email: 'refused.log@example.com' }, log);
    await vi.waitFor(() => expect(msgs(log)).toContain('[FORGOT_PASSWORD] Email not sent; the unused reset link was removed (see the provider error above)'));
    const refused = log.lines.find((l) => l.msg === 'email refused by the provider');
    expect(refused.fields).toMatchObject({ provider: 'resend', error: 'validation_error', statusCode: 403 });
    expect(refused.fields.detail).toContain('only send testing emails');
    expect(refused.fields.detail).not.toContain('me@example.com');
  });

  it('the request id ties the lines of one request together', async () => {
    await createUser({ email: 'traced@example.com' });
    const res = await forgot('traced@example.com').set('X-Request-Id', 'trace-1234-abcd');
    expect(res.headers['x-request-id']).toBe('trace-1234-abcd');
    await vi.waitFor(() => expect(resend.send).toHaveBeenCalled());
  });

  it('a database failure gives a generic error (not "sent") and sends nothing', async () => {
    await createUser({ email: 'dbdown@example.com' });
    const spy = vi.spyOn(User, 'findOne').mockImplementationOnce(() => {
      throw Object.assign(new Error('connection <monitor> to 10.0.0.1:27017 closed'), { name: 'MongoNetworkError' });
    });
    const res = await forgot('dbdown@example.com');
    spy.mockRestore();
    expect(res.status).toBe(500);
    expect(res.body.success).toBe(false);
    expect(JSON.stringify(res.body)).not.toMatch(/Mongo|27017|10\.0\.0\.1/);
    expect(resend.send).not.toHaveBeenCalled();
  });

  it('a failure storing the token also gives a generic error and sends nothing', async () => {
    await createUser({ email: 'dbwrite@example.com' });
    const spy = vi.spyOn(User, 'updateOne').mockImplementationOnce(() => {
      throw Object.assign(new Error('not primary'), { name: 'MongoServerError' });
    });
    const res = await forgot('dbwrite@example.com');
    spy.mockRestore();
    expect(res.status).toBe(500);
    expect(resend.send).not.toHaveBeenCalled();
  });
});

describe('startup email check', () => {
  const base = { NODE_ENV: 'development', MONGODB_URI: 'mongodb+srv://u:p@c.example.net/db', CLIENT_ORIGIN: 'http://localhost:5173', JWT_SECRET: 'x'.repeat(40) };
  const envWith = (extra) => loadEnv({ ...base, RESEND_API_KEY: FAKE_KEY, ...extra });
  const fakeLog = () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() });
  const said = (fn) => JSON.stringify(fn.mock.calls);
  beforeEach(() => resend.list.mockReset());

  it('reads the sender domain from either form, and accepts RESEND_FROM_EMAIL', () => {
    expect(senderDomain('ManaVignan <no-reply@Mail.Example.in>')).toBe('mail.example.in');
    expect(senderDomain('onboarding@resend.dev')).toBe('resend.dev');
    expect(envWith({ RESEND_FROM_EMAIL: 'no-reply@example.in' }).EMAIL_SENDER).toBe('no-reply@example.in');
    expect(envWith({ RESEND_FROM_EMAIL: 'b@example.in', EMAIL_FROM: 'a@example.in' }).EMAIL_SENDER).toBe('a@example.in');
  });

  it("warns that Resend's test sender only reaches the account owner", async () => {
    resend.list.mockResolvedValue({ data: null, error: { name: 'restricted_api_key', statusCode: 401, message: 'restricted' } });
    const log = fakeLog();
    expect(await checkEmailSetup(log, envWith({ EMAIL_FROM: 'onboarding@resend.dev' }))).toEqual({ provider: 'resend', ok: true });
    expect(said(log.warn)).toContain("delivers ONLY to the Resend account owner");
  });

  it('an invalid key is reported as an error, without the key', async () => {
    resend.list.mockResolvedValue({ data: null, error: { name: 'validation_error', statusCode: 401, message: 'API key is invalid' } });
    const log = fakeLog();
    expect(await checkEmailSetup(log, envWith({ EMAIL_FROM: 'no-reply@example.in' }))).toMatchObject({ ok: false, problem: 'validation_error' });
    expect(said(log.error)).toContain('Resend refused the API key');
    expect(said(log.error) + said(log.info) + said(log.warn)).not.toContain(FAKE_KEY);
  });

  it('checks that the sender domain is added and verified (full-access key)', async () => {
    const log = fakeLog();
    resend.list.mockResolvedValue({ data: { data: [{ name: 'example.in', status: 'verified' }] }, error: null });
    expect(await checkEmailSetup(log, envWith({ EMAIL_FROM: 'ManaVignan <no-reply@example.in>' }))).toEqual({ provider: 'resend', ok: true });
    resend.list.mockResolvedValue({ data: { data: [{ name: 'example.in', status: 'pending' }] }, error: null });
    expect(await checkEmailSetup(log, envWith({ EMAIL_FROM: 'no-reply@example.in' }))).toMatchObject({ ok: false, problem: 'domain_not_verified' });
    resend.list.mockResolvedValue({ data: { data: [] }, error: null });
    expect(await checkEmailSetup(log, envWith({ EMAIL_FROM: 'no-reply@other.in' }))).toMatchObject({ ok: false, problem: 'domain_missing' });
  });

  it('says when no provider is configured', async () => {
    const log = fakeLog();
    expect(await checkEmailSetup(log, loadEnv(base))).toMatchObject({ provider: null, ok: false });
    expect(log.warn).toHaveBeenCalled();
  });
});
