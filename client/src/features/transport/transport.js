/**
 * Where Is My Bus inside Mana Vignan: live college buses, routes and stops, read through this
 * app's own API (/api/v1/transport, server modules/transport), which reads the Where Is My Bus
 * service. Students use their Mana Vignan session; nothing here signs in to that service.
 *
 * Drivers and administrators keep using the Where Is My Bus app itself (GPS sharing, buses,
 * routes, assignments): only a link to its sign-in pages lives here.
 */
const DEFAULT_WIMB_URL = 'https://where-is-my-bus-flax.vercel.app';

/** The Where Is My Bus web app's origin (VITE_WIMB_URL, https only; else the deployed app). */
export const WIMB_URL = (() => {
  const url = import.meta.env.VITE_WIMB_URL;
  try {
    if (typeof url === 'string' && url.trim()) {
      const u = new URL(url.trim());
      if (u.protocol === 'https:') return u.origin;
      // A local Where Is My Bus while developing.
      if (import.meta.env.DEV && u.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(u.hostname)) return u.origin;
    }
  } catch {
    /* fall back */
  }
  return DEFAULT_WIMB_URL;
})();

/** Driver and administrator sign-in on Where Is My Bus (opened in a new tab, never framed). */
export const STAFF_LINKS = Object.freeze({
  driver: `${WIMB_URL}/driver/login`,
  admin: `${WIMB_URL}/admin/login`,
});

export const BUS_STATUSES = ['running', 'stopped', 'offline'];

/** Map marker colour for each status (the same green / amber / grey as the status chips). */
export const STATUS_STYLE = {
  running: { color: '#15803D' },
  stopped: { color: '#B4761D' },
  offline: { color: '#64748B' },
};

export const statusStyle = (status) => STATUS_STYLE[status] ?? STATUS_STYLE.offline;

/** Counts per status, for the summary row. */
export function countByStatus(buses = []) {
  const counts = { running: 0, stopped: 0, offline: 0 };
  for (const b of buses) counts[BUS_STATUSES.includes(b.status) ? b.status : 'offline'] += 1;
  return counts;
}

/** Running first, then stopped, then offline; by plate within each. */
export function sortBuses(buses = []) {
  const rank = { running: 0, stopped: 1, offline: 2 };
  return [...buses].sort((a, b) => (rank[a.status] ?? 3) - (rank[b.status] ?? 3) || String(a.plateNumber).localeCompare(String(b.plateNumber)));
}

const norm = (value) => String(value ?? '').toLowerCase().replace(/\s+/g, ' ').trim();

/** The names a bus can be found by on one side of its trip: its start (or end), route name and plate. */
function sideText(bus, side) {
  return [side === 'from' ? bus.startPoint : bus.destination, bus.routeName, bus.plateNumber].map(norm);
}

/** Whether a route serves a place: its name, start, end or one of its stops. */
function routeServes(route, place) {
  if (!route) return false;
  return [route.name, route.origin, route.destination, ...route.stops.map((s) => s.name)].some((v) => norm(v).includes(place));
}

/**
 * Buses for a From / To search, the same rule as the Where Is My Bus passenger home: a bus
 * matches when "from" is in its start (or route name or plate) and "to" in its destination
 * (or route name or plate); a bus on a route whose stops include the place matches too.
 * Empty fields match everything. `exact` says whether anything matched: when nothing does,
 * every live bus is returned so a slightly different place name never hides a running bus.
 */
export function searchBuses(buses = [], { from = '', to = '' } = {}, routesById = new Map()) {
  const f = norm(from);
  const t = norm(to);
  if (!f && !t) return { buses, exact: true, searching: false };
  const hit = (bus, side, q) => !q || sideText(bus, side).some((v) => v.includes(q)) || routeServes(routesById.get(bus.routeId), q);
  const matches = buses.filter((b) => hit(b, 'from', f) && hit(b, 'to', t));
  return matches.length ? { buses: matches, exact: true, searching: true } : { buses, exact: false, searching: true };
}

/** Place names to suggest in the From / To fields: stops, route ends and live trips' ends. */
export function placeSuggestions({ routes = [], stops = [], buses = [] } = {}) {
  const seen = new Map();
  const add = (v) => {
    const s = typeof v === 'string' ? v.trim() : '';
    if (s && !seen.has(norm(s))) seen.set(norm(s), s);
  };
  for (const s of stops) add(s.name);
  for (const r of routes) {
    add(r.origin);
    add(r.destination);
    for (const s of r.stops) add(s.name);
  }
  for (const b of buses) {
    add(b.startPoint);
    add(b.destination);
  }
  return [...seen.values()].sort((a, b) => a.localeCompare(b)).slice(0, 200);
}

/** Routes whose name or stops match a search, for the routes and stops list. */
export function filterRoutes(routes = [], query = '') {
  const q = norm(query);
  if (!q) return routes;
  return routes.filter((r) => routeServes(r, q));
}
