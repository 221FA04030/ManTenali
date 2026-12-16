import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from 'vitest';
import request from 'supertest';
import { buildTestApp, connectTestDb, disconnectTestDb, clearTestDb } from '../../tests/helpers.js';
import { loginAs } from '../../tests/factories.js';
import { resetEnvCache } from '../../config/env.js';
import { busStatus, clearTransportCache } from './transport.service.js';

const BUS_API = 'https://bus-api.example.invalid/api';
const ID = (n) => String(n).padStart(24, 'a');
const now = () => new Date().toISOString();

/** A fake Where Is My Bus API: path -> body (or a function returning { status, body }). */
let upstream;
let calls;
function fakeFetch(url) {
  const path = String(url).replace(BUS_API, '');
  calls.push(path);
  const answer = upstream[path];
  if (answer === 'down') return Promise.reject(new TypeError('fetch failed'));
  const { status = 200, body } = typeof answer === 'function' ? answer() : answer ? { body: answer } : { status: 404, body: { success: false } };
  return Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }));
}
const okBody = (data) => ({ success: true, data });

const route = {
  id: ID(1),
  name: 'Tenali → Vignan',
  origin: 'Tenali',
  destination: 'Vignan',
  distanceKm: 18,
  estimatedMinutes: 40,
  status: 'active',
  isVerified: true,
  stops: [
    { id: ID(12), name: 'Bus Stand', lat: 16.24, lng: 80.64, sequence: 2 },
    { id: ID(11), name: 'Market', lat: 16.23, lng: 80.65, sequence: 1 },
  ],
};
const liveBus = (over = {}) => ({
  tripId: ID(21), busId: ID(31), routeId: ID(1), plateNumber: 'AP07TA1234', routeName: 'Tenali → Vignan',
  startPoint: 'Tenali', destination: 'Vignan', lat: 16.25, lng: 80.63, accuracy: 12, speed: 8, heading: 90,
  recordedAt: now(), receivedAt: now(), status: 'live', tripStatus: 'active', ...over,
});

let app;
beforeAll(async () => {
  await connectTestDb();
  app = buildTestApp();
});
afterAll(disconnectTestDb);
beforeEach(async () => {
  await clearTestDb();
  clearTransportCache();
  calls = [];
  upstream = {
    '/routes': okBody([route]),
    '/stops': okBody([...route.stops, { id: ID(13), name: 'No coords' }]),
    '/tracking/buses': okBody({ buses: [liveBus()], staleAfterSeconds: 120, generatedAt: now() }),
  };
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
  process.env.TRANSPORT_API_URL = BUS_API;
  resetEnvCache();
});
afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.TRANSPORT_API_URL;
  resetEnvCache();
});

describe('Campus Transport gateway', () => {
  it('needs a signed-in account', async () => {
    const res = await request(app).get('/api/v1/transport/live');
    expect(res.status).toBe(401);
    expect(calls).toEqual([]);
  });

  it('says it is unavailable (503) when no bus API is configured', async () => {
    delete process.env.TRANSPORT_API_URL;
    resetEnvCache();
    const { agent } = await loginAs(app);
    const res = await agent.get('/api/v1/transport/live');
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('SERVICE_UNAVAILABLE');
  });

  it('returns routes with ordered stops and only the allowed fields', async () => {
    const { agent } = await loginAs(app);
    const res = await agent.get('/api/v1/transport/network');
    expect(res.status).toBe(200);
    const [r] = res.body.data.routes;
    expect(r).toEqual({
      id: ID(1), name: 'Tenali → Vignan', origin: 'Tenali', destination: 'Vignan', distanceKm: 18, estimatedMinutes: 40,
      stops: [
        { id: ID(11), name: 'Market', lat: 16.23, lng: 80.65, sequence: 1 },
        { id: ID(12), name: 'Bus Stand', lat: 16.24, lng: 80.64, sequence: 2 },
      ],
    });
    // A stop without coordinates cannot be drawn, so it is left out.
    expect(res.body.data.stops.map((s) => s.name)).toEqual(['Bus Stand', 'Market']);
    expect(res.body.data.upstream).toBe('ok');
  });

  it('maps live buses to Running / Stopped / Offline and never forwards unknown fields', async () => {
    upstream['/tracking/buses'] = okBody({
      buses: [
        { ...liveBus(), driverName: 'Ravi', driverPhone: '+91 90000 00000' },
        liveBus({ tripId: ID(22), speed: 0 }),
        liveBus({ tripId: ID(23), status: 'stale' }),
        liveBus({ tripId: ID(24), status: 'waiting', lat: null, lng: null, speed: null, recordedAt: null, receivedAt: null }),
        { tripId: 'not-an-id' },
      ],
    });
    const { agent } = await loginAs(app);
    const res = await agent.get('/api/v1/transport/live');
    expect(res.status).toBe(200);
    const buses = res.body.data.buses;
    expect(buses.map((b) => [b.tripId, b.status])).toEqual([
      [ID(21), 'running'],
      [ID(22), 'stopped'],
      [ID(23), 'offline'],
      [ID(24), 'offline'],
    ]);
    expect(buses[0]).toMatchObject({ plateNumber: 'AP07TA1234', speedKmh: 29, location: { lat: 16.25, lng: 80.63 }, gps: 'live' });
    expect(buses[3]).toMatchObject({ location: null, gps: 'waiting', lastFixAt: null });
    expect(JSON.stringify(res.body)).not.toMatch(/Ravi|90000|driver/i);
  });

  it('shares one bus API read between students and route filters', async () => {
    upstream['/tracking/buses'] = okBody({ buses: [liveBus(), liveBus({ tripId: ID(22), routeId: ID(2) })] });
    const { agent: a } = await loginAs(app);
    const { agent: b } = await loginAs(app, 'user', { email: 'second@example.com' });
    const all = await a.get('/api/v1/transport/live');
    const one = await b.get(`/api/v1/transport/live?routeId=${ID(2)}`);
    expect(all.body.data.buses).toHaveLength(2);
    expect(one.body.data.buses.map((x) => x.tripId)).toEqual([ID(22)]);
    expect(calls.filter((c) => c === '/tracking/buses')).toHaveLength(1);
  });

  it('rejects a malformed route filter', async () => {
    const { agent } = await loginAs(app);
    const res = await agent.get('/api/v1/transport/live?routeId=$ne');
    expect(res.status).toBe(400);
    expect(calls).toEqual([]);
  });

  it('serves the last good answer as stale when the bus API goes down, and 503 with none', async () => {
    const { agent } = await loginAs(app);
    upstream['/tracking/buses'] = 'down';
    const none = await agent.get('/api/v1/transport/live');
    expect(none.status).toBe(503);

    upstream['/tracking/buses'] = okBody({ buses: [liveBus()] });
    await agent.get('/api/v1/transport/live');
    upstream['/tracking/buses'] = 'down';
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 10_000 });
    try {
      const res = await agent.get('/api/v1/transport/live');
      expect(res.status).toBe(200);
      expect(res.body.data.upstream).toBe('stale');
      expect(res.body.data.buses).toHaveLength(1);
      expect(res.body.data.buses[0].status).toBe('running'); // fix still inside its 120 s window
      vi.setSystemTime(Date.now() + 5 * 60_000);
      const later = await agent.get('/api/v1/transport/live');
      expect(later.body.data.upstream).toBe('stale');
      expect(later.body.data.buses[0]).toMatchObject({ status: 'offline', gps: 'stale' }); // too old to be live
    } finally {
      vi.useRealTimers();
    }
  });

  it('returns a trip journey with ETA, next stop and route shape', async () => {
    upstream[`/tracking/trips/${ID(21)}`] = okBody({
      tripId: ID(21), busId: ID(31), routeId: ID(1), plateNumber: 'AP07TA1234', routeName: 'Tenali → Vignan',
      tripStatus: 'active', status: 'live', startedAt: now(),
      location: liveBus(),
      journey: {
        progressPercent: 40, totalKm: 18, remainingKm: 10.8, etaMinutes: 22, etaAt: now(), avgSpeedKmh: 30,
        hasRoadGeometry: true, currentPlace: { name: 'Chinaravuru' },
        nextStop: { name: 'Bus Stand', lat: 16.24, lng: 80.64, etaMinutes: 4, distanceKm: 1.9 },
        stops: [
          { name: 'Market', lat: 16.23, lng: 80.65, sequence: 1, passed: true, etaMinutes: null, distanceKm: 0 },
          { name: 'Bus Stand', lat: 16.24, lng: 80.64, sequence: 2, passed: false, etaMinutes: 4, distanceKm: 1.9 },
        ],
        routeShape: [{ lat: 16.23, lng: 80.65 }, { lat: 16.24, lng: 80.64 }, { lat: 'x', lng: 1 }],
      },
    });
    const { agent } = await loginAs(app);
    const res = await agent.get(`/api/v1/transport/trips/${ID(21).toUpperCase()}`);
    expect(res.status).toBe(200);
    const t = res.body.data;
    expect(t).toMatchObject({ tripId: ID(21), status: 'running', active: true });
    expect(t.journey).toMatchObject({ etaMinutes: 22, progressPercent: 40, currentPlace: 'Chinaravuru', nextStop: { name: 'Bus Stand', etaMinutes: 4 } });
    expect(t.journey.stops.map((s) => s.passed)).toEqual([true, false]);
    expect(t.journey.shape).toEqual([[16.23, 80.65], [16.24, 80.64]]);
  });

  it('404s an unknown trip and 400s a malformed one', async () => {
    const { agent } = await loginAs(app);
    expect((await agent.get(`/api/v1/transport/trips/${ID(99)}`)).status).toBe(404);
    expect((await agent.get('/api/v1/transport/trips/../../drivers')).status).toBe(404);
    expect((await agent.get('/api/v1/transport/trips/nope')).status).toBe(400);
  });

  it('exposes no write or driver endpoint of the bus service', async () => {
    const { agent } = await loginAs(app);
    for (const [method, path] of [['post', '/api/v1/transport/location'], ['post', '/api/v1/transport/trips'], ['get', '/api/v1/transport/drivers']]) {
      const res = await agent[method](path).send({});
      expect(res.status).toBe(404);
    }
    expect(calls).toEqual([]);
  });
});

describe('busStatus', () => {
  it('judges movement from position when the phone reports no speed', () => {
    const t0 = Date.parse('2026-12-15T10:00:00Z');
    const fix = (lat, ms) => ({ tripId: 'x', gps: 'live', at: { lat, lng: 80 }, speed: null, fixAt: new Date(t0 + ms).toISOString() });
    clearTransportCache();
    expect(busStatus(fix(16, 0), t0)).toBe('running'); // first sighting
    expect(busStatus(fix(16, 60_000), t0)).toBe('running'); // still within 90 s
    expect(busStatus(fix(16, 120_000), t0)).toBe('stopped'); // same place for 2 minutes
    expect(busStatus(fix(16.001, 130_000), t0)).toBe('running'); // moved ~110 m
    expect(busStatus({ ...fix(16, 0), gps: 'stale' }, t0)).toBe('offline');
  });
});

describe('Where Is My Bus single sign-on ticket', () => {
  const SECRET = 'wimb-sso-test-secret-0123456789-abcdefghij';
  beforeEach(() => {
    process.env.WIMB_SSO_SECRET = SECRET;
    resetEnvCache();
  });
  afterEach(() => {
    delete process.env.WIMB_SSO_SECRET;
    resetEnvCache();
  });

  it('needs a signed-in, confirmed account', async () => {
    const anon = await request(app).post('/api/v1/transport/wimb-ticket').set('Origin', 'http://localhost:5173').send({});
    expect(anon.status).toBe(401);
    const { agent } = await loginAs(app);
    const res = await agent.post('/api/v1/transport/wimb-ticket').send({});
    expect(res.status).toBe(200);
  });

  it('signs a one-minute, single-use passenger ticket for the signed-in student only', async () => {
    const jwt = (await import('jsonwebtoken')).default;
    const { agent, user } = await loginAs(app, 'admin', { name: 'Ravi Kumar' });
    const res = await agent.post('/api/v1/transport/wimb-ticket').send({ sub: 'someone-else', role: 'admin' });
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    const { ticket, expiresIn } = res.body.data;
    expect(expiresIn).toBe(60);
    const claims = jwt.verify(ticket, SECRET, { algorithms: ['HS256'], issuer: 'mana-vignan', audience: 'where-is-my-bus' });
    expect(claims.sub).toBe(String(user._id)); // never what the client asked for
    expect(claims.typ).toBe('wimb-sso');
    expect(claims.name).toBe('Ravi Kumar');
    expect(claims.exp - claims.iat).toBe(60);
    expect(claims.jti).toMatch(/^[0-9a-f-]{36}$/);
    // Nothing that could grant a role, and no email, goes to Where Is My Bus.
    expect(claims).not.toHaveProperty('role');
    expect(claims).not.toHaveProperty('email');
    // Each ticket is new.
    const again = await agent.post('/api/v1/transport/wimb-ticket').send({});
    expect(jwt.decode(again.body.data.ticket).jti).not.toBe(claims.jti);
  });

  it('is refused from another site', async () => {
    const { agent } = await loginAs(app);
    const res = await agent.post('/api/v1/transport/wimb-ticket').set('Origin', 'https://evil.example').send({});
    expect(res.status).toBe(403);
  });

  it('refuses a blocked account', async () => {
    const { agent, user } = await loginAs(app);
    const { User } = await import('../users/users.model.js');
    await User.updateOne({ _id: user._id }, { status: 'blocked' });
    const { invalidateSessionUsers } = await import('../users/users.service.js');
    invalidateSessionUsers(); // what every user write through the service does
    const res = await agent.post('/api/v1/transport/wimb-ticket').send({});
    expect(res.status).toBe(403);
  });

  it('says it is unavailable (503) when single sign-on is not set up', async () => {
    delete process.env.WIMB_SSO_SECRET;
    resetEnvCache();
    const { agent } = await loginAs(app);
    const res = await agent.post('/api/v1/transport/wimb-ticket').send({});
    expect(res.status).toBe(503);
  });
});
