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
 */

const TIMEOUT_MS = 8_000;
export const TTL = Object.freeze({ network: 60_000, live: 4_000, trip: 5_000 });
/** How long a last good answer may stand in for an unreachable bus API. */
const MAX_FALLBACK_MS = 10 * 60_000;
const MAX_TRIPS_CACHED = 200;
const MAX_SHAPE_POINTS = 1500;
const MAX_STOPS = 300;

const OBJECT_ID = /^[a-f\d]{24}$/i;

// ---------- upstream ----------

function baseUrl() {
  const url = getEnv().TRANSPORT_API_URL;
  if (!url) throw new AppError('SERVICE_UNAVAILABLE', 'Campus Transport is not connected yet.');
  return url;
}

class UpstreamError extends Error {
  constructor(message, status = 0) {
    super(message);
    this.name = 'UpstreamError';
    this.status = status;
  }
}

/** GET a path of the bus API and return its envelope's `data`. */
async function upstreamGet(path) {
  let res;
  try {
    res = await globalThis.fetch(`${baseUrl()}${path}`, {
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      redirect: 'error',
    });
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new UpstreamError('bus API unreachable');
  }
  let body = null;
  try {
    body = await res.json();
  } catch {
    /* not JSON */
  }
  if (res.status === 404 || res.status === 400) throw new UpstreamError('not found', 404);
  if (!res.ok || !body || body.success !== true) throw new UpstreamError(`bus API answered ${res.status}`, res.status);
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

/**
 * Fresh copy within `ttl`; otherwise one load shared by every caller. If the
 * load fails, the last good copy (up to MAX_FALLBACK_MS old) is returned as
 * stale; with none, the request fails with 503.
 */
async function shared(key, ttl, loader) {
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
  try {
    const value = await p;
    return { ...value, upstream: 'ok', fetchedAt: new Date(cache.get(key)?.at ?? Date.now()).toISOString() };
  } catch (err) {
    if (err instanceof AppError) throw err;
    if (err instanceof UpstreamError && err.status === 404) throw AppError.notFound('This trip was not found.');
    if (hit && now - hit.at <= MAX_FALLBACK_MS) return { ...hit.value, upstream: 'stale', fetchedAt: new Date(hit.at).toISOString() };
    throw new AppError('SERVICE_UNAVAILABLE', 'Live bus tracking is not reachable right now. Please try again shortly.');
  }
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
    if (!t) throw new UpstreamError('bad trip', 404);
    return { trip: t };
  });
  return { ...out.trip, upstream: out.upstream, fetchedAt: out.fetchedAt };
}
