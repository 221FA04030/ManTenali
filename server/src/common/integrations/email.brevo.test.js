import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import { loadEnv, resetEnvCache } from '../../config/env.js';
import { sendEmail, checkEmailSetup, parseSender, getEmailStatus } from './email.js';

const FAKE_KEY = 'xkeysib-0123456789abcdef-TESTONLYnotreal';
const SETTINGS = { BREVO_API_KEY: FAKE_KEY, EMAIL_FROM: 'ManaVignan <sender@example.com>', RESEND_API_KEY: 're_test_only_not_a_real_key_0123' };
let saved;
beforeAll(() => {
  saved = Object.fromEntries(Object.keys(SETTINGS).map((k) => [k, process.env[k]]));
  Object.assign(process.env, SETTINGS);
  resetEnvCache();
});
afterAll(() => {
  for (const [k, v] of Object.entries(saved)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  resetEnvCache();
});
afterEach(() => vi.restoreAllMocks());

const reply = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const fakeLog = () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() });
const message = { to: 'person@example.com', subject: 'Reset Your ManaVignan Password', html: '<p>secret link</p>', text: 'secret link', kind: 'password_reset' };

describe('Brevo', () => {
  it('is used first when its key is set (no domain needed), and reads the sender name and address', () => {
    expect(loadEnv({ NODE_ENV: 'development', MONGODB_URI: 'mongodb+srv://u:p@c.example.net/db', CLIENT_ORIGIN: 'http://localhost:5173', JWT_SECRET: 'x'.repeat(40), ...SETTINGS }).EMAIL_PROVIDER).toBe('brevo');
    expect(parseSender('ManaVignan <sender@example.com>')).toEqual({ name: 'ManaVignan', email: 'sender@example.com' });
    expect(parseSender('"Mana Vignan" <a@b.in>')).toEqual({ name: 'Mana Vignan', email: 'a@b.in' });
    expect(parseSender('sender@example.com')).toEqual({ email: 'sender@example.com' });
  });

  it('refuses a key that is not a Brevo API key (for example the SMTP key), without printing it', () => {
    let msg = '';
    try {
      loadEnv({ NODE_ENV: 'development', MONGODB_URI: 'mongodb+srv://u:p@c.example.net/db', CLIENT_ORIGIN: 'http://localhost:5173', JWT_SECRET: 'x'.repeat(40), BREVO_API_KEY: 'xsmtpsib-wrong-kind-of-key' });
    } catch (err) {
      msg = err.message;
    }
    expect(msg).toMatch(/BREVO_API_KEY must be a Brevo API key/);
    expect(msg).not.toContain('xsmtpsib-wrong-kind-of-key');
  });

  it('accepted: posts to Brevo with the key in a header and returns its message id', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(reply(201, { messageId: '<abc@smtp-relay.mailin.fr>' }));
    const log = fakeLog();
    expect(await sendEmail(message, log)).toEqual({ accepted: true, id: '<abc@smtp-relay.mailin.fr>' });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.brevo.com/v3/smtp/email');
    expect(init.method).toBe('POST');
    expect(init.headers['api-key']).toBe(FAKE_KEY);
    expect(JSON.parse(init.body)).toEqual({
      sender: { name: 'ManaVignan', email: 'sender@example.com' },
      to: [{ email: 'person@example.com' }],
      subject: 'Reset Your ManaVignan Password',
      htmlContent: '<p>secret link</p>',
      textContent: 'secret link',
      tags: ['password_reset'],
    });
    expect(JSON.stringify(log.info.mock.calls)).not.toMatch(/secret link|xkeysib|person@example\.com/);
  });

  it('refused: says so and logs Brevo\'s code, status and masked detail, never the key', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(reply(400, { code: 'invalid_parameter', message: 'Sender sender@example.com is not valid' }));
    const log = fakeLog();
    expect(await sendEmail(message, log)).toEqual({ accepted: false, reason: 'failed' });
    const [fields, text] = log.error.mock.calls[0];
    expect(text).toBe('email refused by the provider');
    expect(fields).toMatchObject({ provider: 'brevo', error: 'invalid_parameter', statusCode: 400 });
    expect(fields.detail).toContain('s***@example.com');
    expect(JSON.stringify(log.error.mock.calls)).not.toMatch(/xkeysib|sender@example\.com|person@example\.com/);
  });

  it('cannot reach Brevo: reported as failed', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('fetch failed'));
    expect(await sendEmail(message, fakeLog())).toEqual({ accepted: false, reason: 'failed' });
  });

  it('startup check: key refused, sender missing, sender not confirmed, ready', async () => {
    const env = loadEnv({ NODE_ENV: 'development', MONGODB_URI: 'mongodb+srv://u:p@c.example.net/db', CLIENT_ORIGIN: 'http://localhost:5173', JWT_SECRET: 'x'.repeat(40), ...SETTINGS });
    const fetchMock = vi.spyOn(globalThis, 'fetch');
    const log = fakeLog();

    fetchMock.mockResolvedValueOnce(reply(401, { code: 'unauthorized', message: 'Key not found' }));
    expect(await checkEmailSetup(log, env)).toMatchObject({ provider: 'brevo', ok: false });
    expect(JSON.stringify(log.error.mock.calls)).toContain('Brevo refused the API key');

    fetchMock.mockResolvedValueOnce(reply(200, { senders: [{ email: 'other@example.com', active: true }] }));
    expect(await checkEmailSetup(log, env)).toMatchObject({ ok: false, problem: 'sender_missing' });

    fetchMock.mockResolvedValueOnce(reply(200, { senders: [{ email: 'Sender@Example.com', active: false }] }));
    expect(await checkEmailSetup(log, env)).toMatchObject({ ok: false, problem: 'sender_not_confirmed' });

    fetchMock.mockResolvedValueOnce(reply(200, { senders: [{ email: 'sender@example.com', active: true }] }));
    expect(await checkEmailSetup(log, env)).toEqual({ provider: 'brevo', ok: true });
    expect(fetchMock.mock.calls.at(-1)[0]).toBe('https://api.brevo.com/v3/senders');

    const everything = JSON.stringify([log.info.mock.calls, log.warn.mock.calls, log.error.mock.calls]);
    expect(everything).not.toContain(FAKE_KEY);
  });
});

describe('email status for /health', () => {
  it('an IP address Brevo has not authorised: the send is refused, logged with Brevo\'s code, and the status says so', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      reply(401, { code: 'unauthorized', message: 'We have detected you are using an unrecognised IP address 203.0.113.9. If you performed this action make sure to add the new IP address' }),
    );
    const log = fakeLog();
    expect(await sendEmail(message, log)).toEqual({ accepted: false, reason: 'failed' });
    expect(log.error.mock.calls[0][0]).toMatchObject({ provider: 'brevo', statusCode: 401, error: 'unauthorized' });
    expect(log.error.mock.calls[0][0].detail).toContain('unrecognised IP address');
    expect(getEmailStatus()).toMatchObject({ provider: 'brevo', lastSend: 'refused', lastSendError: '401 unauthorized' });
  });

  it('an accepted send clears the error; the status never holds an address, key, message or id', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(reply(201, { messageId: '<abc@smtp-relay.mailin.fr>' }));
    await sendEmail(message, fakeLog());
    const s = getEmailStatus();
    expect(s).toMatchObject({ provider: 'brevo', lastSend: 'accepted', lastSendError: null });
    expect(JSON.stringify(s)).not.toMatch(/xkeysib|@|secret link|Reset Your/);
  });

  it('the startup check outcome is kept (ok, or what is wrong)', async () => {
    const env = loadEnv({ NODE_ENV: 'development', MONGODB_URI: 'mongodb+srv://u:p@c.example.net/db', CLIENT_ORIGIN: 'http://localhost:5173', JWT_SECRET: 'x'.repeat(40), ...SETTINGS });
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(reply(200, { senders: [{ email: 'sender@example.com', active: false }] }));
    await checkEmailSetup(fakeLog(), env);
    expect(getEmailStatus(env).setup).toBe('sender_not_confirmed');
  });
});
