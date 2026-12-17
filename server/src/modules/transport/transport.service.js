import { AppError } from '../../common/errors/index.js';
import { getEnv } from '../../config/env.js';

/**
 * Campus Transport: a read-only gateway to the existing Where Is My Bus API
 * (TRANSPORT_API_URL). That service stays the single source of truth for
 * buses, routes, stops, trips and driver GPS: its drivers (web and Android
 * app) keep uploading locations to it, with its own validation. This module
 * only reads its PUBLIC passenger endpoints:
 *
 *   GET /routes, GET /stops            -> network (routes with their stops)
 *   GET /tracking/buses                -> buses on an active trip, with the latest fix
 *   GET /tracking/trips/:tripId        -> one trip's journey: ETA, next stop, stop timeline
 *
 * Every answer is reduced to an allow-list of fields (nothing else from the
 * upstream reaches students) and shared between all students for a few
 * seconds, so the bus API sees about one request per interval however many
 * students are watching. If the bus API is down, the last good answer is
 * served with `upstream: 'stale'` so the app can say how old it is.
 *
 * A failure answers 503 with `details.reason`, so the app can tell students
 * what is going on without showing them anything internal:
 *   not_configured - TRANSPORT_API_URL is not set on this server
 *   waking         - the bus API is still starting (a sleeping Render service
 *                    takes up to a minute); the read carries on in the background
 *   unreachable    - no answer, or an error page, from the bus API
 * The server log gets the upstream path, HTTP status and time taken.
 */

/**
 * A read of the bus API may take this long: a Render service that has gone to
 * sleep answers its first request only once it has started (30-60 s).
 */
const UPSTREAM_TIMEOUT_MS = 70_000;
/**
 * A student's request waits this long for that read (below the app's own 30 s
 * request timeout); after it the student is told the service is waking up, and
 * the read goes on so the next poll is answered from the cache.
 */
export const TIMING = { waitMs: 12_000 };
export const TTL = Object.freeze({ network: 60_000, live: 4_000, trip: 5_000 });
/** How long a last good answer may stand in for an unreachable bus API. */
const MAX_FALLBACK_MS = 10 * 60_000;
const MAX_TRIPS_CACHED = 200;
const MAX_SHAPE_POINTS = 1500;
const MAX_STOPS = 300;

const OBJECT_ID = /^[a-f\d]{24}$/i;

// ---------- upstream ----------

/** The 503 a student gets, with a reason the app can explain; `upstream` is for the server log only. */
function unavailable(reason, message, upstream) {
  const err = new AppError('SERVICE_UNAVAILABLE', message, { reason });
  if (upstream) err.upstream = upstream;
  return err;
}

function baseUrl() {
  const url = getEnv().TRANSPORT_API_URL;
  if (!url) {
    throw unavailable('not_configured', 'Live bus tracking has not been set up yet.', { problem: 'TRANSPORT_API_URL is not set' });
  }
  return url;
}

class UpstreamError extends Error {
  /** `info`: { path, status, ms, problem } for the server log. */
  constructor(message, info) {
    super(message);
    this.name = 'UpstreamError';
    this.status = info.status ?? 0;
    this.info = info;
  }
}

/** GET a path of the bus API and return its envelope's `data`. */
async function upstreamGet(path) {
  const url = `${baseUrl()}${path}`;
  const started = Date.now();
  const info = (extra) => ({ path, ms: Date.now() - started, ...extra });
  let res;
  try {
    res = await globalThis.fetch(url, {
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
      redirect: 'error',
    });
  } catch (err) {
    const timedOut = err?.name === 'TimeoutError' || err?.name === 'AbortError';
    throw new UpstreamError('bus API unreachable', info({ problem: timedOut ? 'timeout' : `network: ${err?.cause?.code ?? err?.name ?? 'error'}` }));
  }
  let body = null;
  try {
    body = await res.json();
  } catch {
    /* not JSON (an HTML error page from the host, for example) */
  }
  if (res.status === 404 || res.status === 400) throw new UpstreamError('not found', info({ status: 404, problem: `answered ${res.status}` }));
  if (!res.ok || !body || body.success !== true) {
    const problem = !body ? 'not a JSON answer' : body.success !== true ? 'answer without success: true' : 'error status';
    throw new UpstreamError(`bus API answered ${res.status}`, info({ status: res.status, problem }));
  }
  return body.data;
}

// ---------- allow-listing (the bus API's shapes -> this app's) ----------

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const str = (v, max = 120) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
const id = (v) => (typeof v === 'string' && OBJECT_ID.test(v) ? v.toLowerCase() : null);
const date = (v) => {
  const t = v ? new Date(v).getTime() : NaN;
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
};
const lat = (v) => (num(v) !== null && v >= -90 && v <= 90 ? v : null);
const lng = (v) => (num(v) !== null && v >= -180 && v <= 180 ? v : null);
const point = (p) => (p && lat(p.lat) !== null && lng(p.lng) !== null ? { lat: p.lat, lng: p.lng } : null);
const arr = (v) => (Array.isArray(v) ? v : []);

export function toStop(s) {
  const at = point(s);
  if (!s || !at) return null;
  return { id: id(s.id), name: str(s.name) ?? '', ...at };
}

export function toRoute(r) {
  if (!r || !id(r.id)) return null;
  const stops = arr(r.stops)
    .slice(0, MAX_STOPS)
    .map((s) => (toStop(s) ? { ...toStop(s), sequence: num(s.sequence) } : null))
    .filter(Boolean)
    .sort((a, b) => (a.sequence ?? 0) - (b.sequence ?? 0));
  return {
    id: id(r.id),
    name: str(r.name) ?? '',
    origin: str(r.origin),
    destination: str(r.destination),
    distanceKm: num(r.distanceKm),
    estimatedMinutes: num(r.estimatedMinutes),
    stops,
  };
}

/**
 * Running / Stopped / Offline from the bus API's GPS freshness (live, stale,
 * or waiting for the first fix) and movement. Speed is metres per second
 * (browser and Android GPS); when a phone does not report it, movement is
 * judged from where this server last saw the bus.
 */
const MOVING_MPS = 1.4; // about 5 km/h: slower is walking pace or a crawl at a stop
const MOVED_METRES = 30;
const STILL_AFTER_MS = 90_000;
const lastMove = new Map(); // tripId -> { lat, lng, at }

function metresBetween(a, b) {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.sqrt(h));
}

export function busStatus({ tripId, gps, at, speed, fixAt }, now = Date.now()) {
  if (gps !== 'live' || !at) return 'offline';
  if (speed !== null) return speed >= MOVING_MPS ? 'running' : 'stopped';
  const seenAt = fixAt ? new Date(fixAt).getTime() : now;
  const before = lastMove.get(tripId);
  if (!before || metresBetween(before, at) >= MOVED_METRES) {
    if (lastMove.size >= 1000) lastMove.clear();
    lastMove.set(tripId, { ...at, at: seenAt });
    return 'running';
  }
  return seenAt - before.at > STILL_AFTER_MS ? 'stopped' : 'running';
}

export function toBus(b, now = Date.now()) {
  const tripId = id(b?.tripId);
  if (!tripId) return null;
  const gps = ['live', 'stale', 'waiting'].includes(b.status) ? b.status : 'stale';
  const at = point(b);
  const speed = num(b.speed) !== null && b.speed >= 0 ? b.speed : null;
  // The earlier of capture and receipt, as the bus API itself judges freshness.
  const times = [date(b.recordedAt), date(b.receivedAt)].filter(Boolean).map((t) => new Date(t).getTime());
  const fixAt = times.length ? new Date(Math.min(...times)).toISOString() : null;
  return {
    tripId,
    busId: id(b.busId),
    routeId: id(b.routeId),
    plateNumber: str(b.plateNumber, 20) ?? '',
    routeName: str(b.routeName) ?? '',
    startPoint: str(b.startPoint),
    destination: str(b.destination),
    location: at,
    accuracyM: num(b.accuracy),
    speedKmh: speed === null ? null : Math.round(speed * 3.6),
    heading: num(b.heading),
    lastFixAt: fixAt,
    gps,
    status: busStatus({ tripId, gps, at, speed, fixAt }, now),
  };
}

function toJourneyStop(s) {
  const at = point(s);
  if (!at) return null;
  return {
    name: str(s.name) ?? '',
    ...at,
    sequence: num(s.sequence),
    passed: s.passed === true,
    etaMinutes: num(s.etaMinutes),
    etaAt: date(s.etaAt),
    distanceKm: num(s.distanceKm),
  };
}

export function toTrip(t, now = Date.now()) {
  const tripId = id(t?.tripId);
  if (!tripId) return null;
  const loc = t.location ?? {};
  const bus = toBus({ ...loc, tripId, busId: t.busId, routeId: t.routeId, plateNumber: t.plateNumber, routeName: t.routeName, startPoint: t.startPoint, destination: t.destination, status: loc.status ?? (t.status === 'waiting' ? 'waiting' : 'stale') }, now);
  const j = t.journey ?? {};
  const next = j.nextStop && point(j.nextStop) ? toJourneyStop(j.nextStop) : null;
  return {
    ...bus,
    active: t.tripStatus === 'active',
    startedAt: date(t.startedAt),
    endedAt: date(t.endedAt),
    journey: {
      progressPercent: num(j.progressPercent),
      totalKm: num(j.totalKm),
      remainingKm: num(j.remainingKm),
      etaMinutes: num(j.etaMinutes),
      etaAt: date(j.etaAt),
      avgSpeedKmh: num(j.avgSpeedKmh),
      currentPlace: str(j.currentPlace?.name ?? j.currentPlace, 160),
      onRoads: j.hasRoadGeometry === true,
      nextStop: next,
      stops: arr(j.stops).slice(0, MAX_STOPS).map(toJourneyStop).filter(Boolean),
      // [lat, lng] pairs: compact, and what Leaflet draws directly.
      shape: arr(j.routeShape).slice(0, MAX_SHAPE_POINTS).map(point).filter(Boolean).map((p) => [p.lat, p.lng]),
    },
  };
}

// ---------- shared cache ----------

const cache = new Map(); // key -> { value, at }
const inflight = new Map(); // key -> Promise

/** Test helper. */
export function clearTransportCache() {
  cache.clear();
  inflight.clear();
  lastMove.clear();
}

const STILL_LOADING = Symbol('still loading');
const waitAtMost = (p, ms) => {
  let timer;
  return Promise.race([p, new Promise((resolve) => { timer = setTimeout(resolve, ms, STILL_LOADING); })]).finally(() => clearTimeout(timer));
};

/**
 * Fresh copy within `ttl`; otherwise one load shared by every caller, waited
 * for at most TIMING.waitMs (the load itself carries on and fills the cache). If the
 * load fails or is still going, the last good copy (up to MAX_FALLBACK_MS old)
 * is returned as stale; with none, the request fails with 503 and a reason.
 */
async function shared(key, ttl, loader, { notFoundIsAnswer = false } = {}) {
  const hit = cache.get(key);
  const now = Date.now();
  if (hit && now - hit.at <= ttl) return { ...hit.value, upstream: 'ok', fetchedAt: new Date(hit.at).toISOString() };
  let p = inflight.get(key);
  if (!p) {
    p = loader().then((value) => {
      if (cache.size >= MAX_TRIPS_CACHED + 10 && !cache.has(key)) cache.delete(cache.keys().next().value);
      cache.set(key, { value, at: Date.now() });
      return value;
    });
    p.finally(() => inflight.delete(key)).catch(() => {});
    inflight.set(key, p);
  }
  const fallback = () => (hit && now - hit.at <= MAX_FALLBACK_MS ? { ...hit.value, upstream: 'stale', fetchedAt: new Date(hit.at).toISOString() } : null);
  let value;
  try {
    value = await waitAtMost(p, TIMING.waitMs);
  } catch (err) {
    if (err instanceof AppError) throw err;
    // Only a trip can be "not found"; a 404 for the bus list or routes means TRANSPORT_API_URL is wrong.
    if (notFoundIsAnswer && err instanceof UpstreamError && err.status === 404) throw AppError.notFound('This trip was not found.');
    if (err instanceof UpstreamError && err.status === 404) err.info.problem = 'path not found: TRANSPORT_API_URL must end in /api (e.g. https://host/api)';
    const stale = fallback();
    if (stale) return stale;
    throw unavailable('unreachable', 'Live bus tracking is not reachable right now. Please try again shortly.', err?.info ?? { problem: err?.name });
  }
  if (value === STILL_LOADING) {
    const stale = fallback();
    if (stale) return stale;
    throw unavailable('waking', 'Live bus tracking is starting up. Please wait a moment.', { problem: `no answer within ${TIMING.waitMs} ms; still waiting in the background` });
  }
  return { ...value, upstream: 'ok', fetchedAt: new Date(cache.get(key)?.at ?? Date.now()).toISOString() };
}

/**
 * Start a read of the bus API without waiting for it, so a sleeping Render
 * service begins waking when this server starts, before the first student asks.
 */
export function wakeTransport() {
  if (!getEnv().TRANSPORT_API_URL) return Promise.resolve({ configured: false });
  return getLive().then(
    (r) => ({ configured: true, ok: true, buses: r.buses.length }),
    (err) => ({ configured: true, ok: false, reason: err?.details?.reason, upstream: err?.upstream }),
  );
}

// ---------- reads ----------

/** Active routes (each with its ordered stops) and every stop. */
export function getNetwork() {
  return shared('network', TTL.network, async () => {
    const [routes, stops] = await Promise.all([upstreamGet('/routes'), upstreamGet('/stops')]);
    return {
      routes: arr(routes).map(toRoute).filter(Boolean),
      stops: arr(stops).slice(0, 2000).map(toStop).filter((s) => s?.id),
    };
  });
}

/** Buses on an active trip, optionally of one route. One upstream read serves every filter. */
export async function getLive({ routeId } = {}) {
  const all = await shared('live', TTL.live, async () => {
    const data = await upstreamGet('/tracking/buses');
    const now = Date.now();
    return {
      buses: arr(data?.buses).map((b) => toBus(b, now)).filter(Boolean),
      staleAfterSeconds: num(data?.staleAfterSeconds),
    };
  });
  let buses = all.buses;
  if (all.upstream === 'stale') {
    // The bus API is unreachable: a fix that has outlived its freshness window is no longer live.
    const limitMs = (all.staleAfterSeconds ?? 120) * 1000;
    const now = Date.now();
    buses = buses.map((b) => (b.gps === 'live' && (!b.lastFixAt || now - new Date(b.lastFixAt).getTime() > limitMs) ? { ...b, gps: 'stale', status: 'offline' } : b));
  }
  if (routeId) buses = buses.filter((b) => b.routeId === routeId);
  return { ...all, buses };
}

/** One trip with its journey: ETA, next stop, stop timeline and route shape. */
export async function getTrip(tripId) {
  const out = await shared(`trip:${tripId}`, TTL.trip, async () => {
    const t = toTrip(await upstreamGet(`/tracking/trips/${tripId}`));
    if (!t) throw new UpstreamError('bad trip', { path: `/tracking/trips/${tripId}`, status: 404, problem: 'unusable trip' });
    return { trip: t };
  }, { notFoundIsAnswer: true });
  return { ...out.trip, upstream: out.upstream, fetchedAt: out.fetchedAt };
}
