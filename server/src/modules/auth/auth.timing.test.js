import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import pino from 'pino';
import { createApp } from '../../app.js';
import { loadEnv } from '../../config/env.js';
import { connectTestDb, disconnectTestDb, clearTestDb, TEST_ORIGIN } from '../../tests/helpers.js';
import { createUser, TEST_PASSWORD } from '../../tests/factories.js';
import { User } from '../users/users.model.js';

/**
 * Sign-in reports how long each step took (Server-Timing + one "[LOGIN] timings" log line per
 * request id), so slow sign-ins can be split up in production. Never the email, password or token.
 */
let app;
let lines;
beforeAll(async () => {
  await connectTestDb();
  lines = [];
  const logger = pino({ level: 'info' }, { write: (s) => lines.push(JSON.parse(s)) });
  app = createApp({ env: loadEnv(process.env), logger });
});
afterAll(disconnectTestDb);
beforeEach(async () => {
  await clearTestDb();
  lines.length = 0;
});

const login = (body) => request(app).post('/api/v1/auth/login').set('Origin', TEST_ORIGIN).send(body);
const timingNames = (res) => (res.headers['server-timing'] ?? '').split(',').map((p) => p.trim().split(';')[0]);
const signInLogs = () => lines.filter((l) => l.msg === '[LOGIN] timings');

describe('sign-in timing', () => {
  it('a correct sign-in reports lookup, verify, session and profile, and logs them under its request id', async () => {
    const user = await createUser();
    const res = await login({ email: user.email, password: TEST_PASSWORD });
    expect(res.status).toBe(200);
    expect(timingNames(res)).toEqual(expect.arrayContaining(['app', 'db', 'lookup', 'verify', 'session', 'profile']));

    const [log] = signInLogs();
    expect(log).toMatchObject({ outcome: 'ok', requestId: res.headers['x-request-id'] });
    for (const k of ['totalMs', 'lookupMs', 'verifyMs', 'sessionMs', 'profileMs']) expect(log[k]).toBeTypeOf('number');
    const text = JSON.stringify(log);
    expect(text).not.toContain(user.email);
    expect(text).not.toContain(TEST_PASSWORD);
    expect(text).not.toMatch(/mt_session|eyJ|\$2b\$/); // no cookie, JWT or hash
  });

  it('one database query and one password check per sign-in (no repeated lookups)', async () => {
    const user = await createUser();
    const res = await login({ email: user.email, password: TEST_PASSWORD });
    expect(res.headers['server-timing']).toMatch(/db;dur=[\d.]+;desc="1 queries, 1 rounds"/);
    expect(timingNames(res).filter((n) => n === 'verify')).toHaveLength(1);
  });

  it('a wrong password is still refused and logged as refused, with the steps it took', async () => {
    const user = await createUser();
    const res = await login({ email: user.email, password: 'Wrong-password-1' });
    expect(res.status).toBe(401);
    expect(timingNames(res)).toEqual(expect.arrayContaining(['lookup', 'verify']));
    expect(timingNames(res)).not.toContain('session');
    expect(res.headers['set-cookie']).toBeUndefined();
    expect(signInLogs()[0]).toMatchObject({ outcome: 'refused' });
    expect(JSON.stringify(signInLogs()[0])).not.toContain('Wrong-password-1');
  });

  it('an unknown email pays the same password check (no timing hint that the address is unregistered)', async () => {
    const res = await login({ email: 'nobody@example.com', password: TEST_PASSWORD });
    expect(res.status).toBe(401);
    expect(timingNames(res)).toEqual(expect.arrayContaining(['lookup', 'verify']));
    expect(signInLogs()[0]).toMatchObject({ outcome: 'refused' });
  });

  it('a blocked account stays blocked and is logged as blocked', async () => {
    const user = await createUser();
    await User.updateOne({ _id: user._id }, { $set: { status: 'blocked' } });
    const res = await login({ email: user.email, password: TEST_PASSWORD });
    expect(res.status).toBe(403);
    expect(res.headers['set-cookie']).toBeUndefined();
    expect(signInLogs()[0]).toMatchObject({ outcome: 'blocked' });
  });
});
