/**
 * Requests started by public/early.js before the app's code arrived. Each can
 * be taken once; it resolves to the response `data`, or null when it is
 * missing, too old, failed or does not match (the caller then fetches normally).
 */
const MAX_AGE_MS = 30_000;

function take(name, matches = () => true) {
  const early = typeof window !== 'undefined' ? window.__mtEarly : null;
  const entry = early?.[name];
  if (!entry || !matches(entry) || Date.now() - early.at > MAX_AGE_MS) return null;
  delete early[name]; // only once: later loads always ask the server again
  return entry.promise.then((body) => (body?.success ? body.data : null)).catch(() => null);
}

/** The early GET /home, if it was for the same area (and no "near me"). */
export function takeEarlyHome(params) {
  const keys = Object.keys(params);
  return take('home', (e) => (keys.length === 0 && !e.area) || (keys.length === 1 && params.area && params.area === e.area));
}

/** The early GET /categories?type=business. */
export function takeEarlyCategories() {
  return take('categories');
}
