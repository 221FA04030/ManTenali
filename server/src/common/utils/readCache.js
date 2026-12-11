import { noteCache } from './requestContext.js';
import { caching } from './cacheSwitch.js';

/**
 * In-memory read-through cache for PUBLIC data (stale-while-revalidate).
 *
 * The API's response time is dominated by database round trips (Server-Timing
 * `db`), so public reads that many visitors share - the Home feed, lists,
 * categories, search - are kept here for a short time:
 *
 * - fresh (FRESH_MS): returned at once;
 * - stale (up to MAX_STALE_MS): returned at once while one background
 *   refresh runs, so the next visitor gets fresh data;
 * - older, or written since: loaded again (concurrent callers share one load).
 *
 * Correctness rules:
 * - Only data that is the same for every viewer may be cached. Callers decide:
 *   anything that depends on the signed-in user (likes, owner previews,
 *   admin views) must not go through here.
 * - Every successful write request bumps the generation (`invalidateReads`,
 *   called by the `invalidateOnWrite` middleware), so a change is visible on
 *   this server's next read. With several API instances, another instance can
 *   serve data up to FRESH_MS + MAX_STALE_MS old.
 * - Time-based rules (offer validity, notice expiry) are applied when the data
 *   is loaded, so they can lag by at most the same window.
 */
export const FRESH_MS = 20_000;
export const MAX_STALE_MS = 120_000;
const MAX_ENTRIES = 500;

const entries = new Map(); // key -> { value, at, gen, refreshing }
const loading = new Map(); // key -> Promise (in-flight first loads, shared)
let generation = 0;

export function invalidateReads() {
  generation += 1;
  entries.clear();
}

/** Test helper. */
export function clearReadCache() {
  entries.clear();
  loading.clear();
}

function store(key, value, gen) {
  if (gen !== generation) return; // a write happened while loading: don't keep old data
  if (entries.size >= MAX_ENTRIES && !entries.has(key)) entries.delete(entries.keys().next().value); // oldest first
  entries.delete(key); // re-insert to keep insertion order = recency
  entries.set(key, { value, at: Date.now(), gen, refreshing: false });
}

function load(key, loader) {
  const pending = loading.get(key);
  if (pending) return pending;
  const gen = generation;
  const p = Promise.resolve()
    .then(loader)
    .then((value) => {
      store(key, value, gen);
      return value;
    })
    .finally(() => loading.delete(key));
  loading.set(key, p);
  return p;
}

/**
 * Return the cached value for `key`, or load it with `loader`.
 * Values must be plain data (they are shared between requests; never mutate them).
 */
export async function cachedRead(key, loader) {
  if (!caching.enabled) return loader();
  const e = entries.get(key);
  const now = Date.now();
  if (e && e.gen === generation) {
    const age = now - e.at;
    if (age <= FRESH_MS) {
      noteCache('hit');
      return e.value;
    }
    if (age <= FRESH_MS + MAX_STALE_MS) {
      noteCache('stale');
      if (!e.refreshing) {
        e.refreshing = true;
        // Background refresh, outside this request's timing; errors keep the stale copy.
        load(key, loader).catch(() => {
          e.refreshing = false;
        });
      }
      return e.value;
    }
  }
  noteCache('miss');
  return load(key, loader);
}

/** Paths whose writes never change public content (sign-in, analytics beacons, upload signatures, user reports). */
const NO_INVALIDATE = [/^\/auth\//, /^\/analytics\//, /^\/media\//, /^\/reports\/?$/, /^\/notifications\//, /^\/marketplace\/listings\/[a-f\d]{24}\/contact$/i];

/**
 * After every successful non-GET request (except the paths above), drop the
 * cached public reads. Mounted on the API router.
 */
export function invalidateOnWrite(req, res, next) {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return next();
  if (NO_INVALIDATE.some((rx) => rx.test(req.path))) return next();
  // Before the response is sent, so a client that re-reads right after the write sees the change.
  const writeHead = res.writeHead;
  res.writeHead = function invalidatingWriteHead(status, ...rest) {
    if ((typeof status === 'number' ? status : res.statusCode) < 400) invalidateReads();
    return writeHead.call(this, status, ...rest);
  };
  return next();
}

/**
 * Controller helper. `shared` reads are the same for everyone and always use the
 * cache. `anonymousOnly` reads can differ for a signed-in viewer (likes, an owner's
 * or admin's preview), so only visitors without a session share the cached copy.
 */
export function publicRead(req, name, args, loader, { anonymousOnly = false } = {}) {
  if (anonymousOnly && req.user) return loader();
  return cachedRead(`${name}:${JSON.stringify(args)}`, loader);
}
