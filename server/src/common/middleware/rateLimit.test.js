import { describe, it, expect } from 'vitest';
import express from 'express';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { clientKey, createGlobalLimiters, createRateLimiter } from './rateLimit.js';
import { SESSION_COOKIE } from '../utils/jwt.js';

function appWith(limits) {
  const app = express();
  app.use(cookieParser());
  app.use(createGlobalLimiters({ windowMs: 60_000, ...limits }));
  app.get('/x', (_req, res) => res.json({ ok: true }));
  return app;
}
const as = (app, token) => {
  const r = request(app).get('/x');
  return token ? r.set('Cookie', `${SESSION_COOKIE}=${token}`) : r;
};

describe('API-wide rate limits', () => {
  it('counts each signed-in session separately, so people sharing one network (campus Wi-Fi) do not lock each other out', async () => {
    const app = appWith({ perClient: 3, perIp: 100 });
    for (let i = 0; i < 3; i += 1) expect((await as(app, 'student-a')).status).toBe(200);
    const blocked = await as(app, 'student-a');
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe('RATE_LIMITED');
    // Same IP, another student: their own budget.
    expect((await as(app, 'student-b')).status).toBe(200);
    // Anonymous visitors from that IP have the IP's own budget too.
    expect((await as(app)).status).toBe(200);
  });

  it('still caps a whole IP, including anyone inventing cookies to get fresh budgets', async () => {
    const app = appWith({ perClient: 100, perIp: 5 });
    for (let i = 0; i < 5; i += 1) expect((await as(app, `made-up-${i}`)).status).toBe(200);
    expect((await as(app, 'made-up-new')).status).toBe(429);
  });

  it('action limits (posting an ad, contacting a seller...) count per person by default, not per network', async () => {
    const app = express();
    app.use(cookieParser());
    app.post('/ads', createRateLimiter({ windowMs: 60_000, limit: 2 }), (_req, res) => res.status(201).end());
    const post = (token) => request(app).post('/ads').set('Cookie', `${SESSION_COOKIE}=${token}`);
    expect((await post('a')).status).toBe(201);
    expect((await post('a')).status).toBe(201);
    expect((await post('a')).status).toBe(429);
    expect((await post('b')).status).toBe(201); // same IP, another person
    // `by: 'ip'` still counts the whole network when wanted.
    const net = express();
    net.use(cookieParser());
    net.get('/x', createRateLimiter({ windowMs: 60_000, limit: 1, by: 'ip' }), (_req, res) => res.end());
    expect((await request(net).get('/x').set('Cookie', `${SESSION_COOKIE}=a`)).status).toBe(200);
    expect((await request(net).get('/x').set('Cookie', `${SESSION_COOKIE}=b`)).status).toBe(429);
  });

  it('a failures-only limit (wrong passwords) never counts successful requests', async () => {
    const app = express();
    app.use(express.json());
    app.post('/login', createRateLimiter({ windowMs: 60_000, limit: 2, by: 'ip', failuresOnly: true }), (req, res) =>
      res.status(req.body.ok ? 200 : 401).end(),
    );
    const login = (ok) => request(app).post('/login').send({ ok });
    for (let i = 0; i < 5; i += 1) expect((await login(true)).status).toBe(200); // correct sign-ins: no limit
    expect((await login(false)).status).toBe(401);
    expect((await login(false)).status).toBe(401);
    expect((await login(false)).status).toBe(429); // the third wrong password in the window
    expect((await login(true)).status).toBe(429); // and the limit holds until the window ends
  });

  it('keys a session by a hash of its cookie, never the token itself', () => {
    const key = clientKey({ cookies: { [SESSION_COOKIE]: 'secret.jwt.value' }, ip: '1.2.3.4' });
    expect(key).toMatch(/^s:[0-9a-f]{32}$/);
    expect(key).not.toContain('secret');
    expect(clientKey({ cookies: {}, ip: '1.2.3.4' })).toBe('ip:1.2.3.4');
  });
});
