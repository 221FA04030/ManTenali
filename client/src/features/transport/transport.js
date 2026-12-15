/**
 * Campus Transport helpers: bus status display, map colours and the optional
 * link for drivers (they share GPS from the Where Is My Bus driver app, which
 * stays the one place driver accounts and location uploads live).
 */
export const BUS_STATUSES = ['running', 'stopped', 'offline'];

/** Map marker colour for each status (the same green / amber / grey as the status chips). */
export const STATUS_STYLE = {
  running: { color: '#15803D' },
  stopped: { color: '#B4761D' },
  offline: { color: '#64748B' },
};

export const statusStyle = (status) => STATUS_STYLE[status] ?? STATUS_STYLE.offline;

/** Where drivers go to share their bus location. Optional: hidden when not configured. */
export const DRIVER_APP_URL = (() => {
  const url = import.meta.env.VITE_TRANSPORT_DRIVER_URL;
  return typeof url === 'string' && /^https:\/\/\S+$/.test(url) ? url : null;
})();

/** Counts per status, for the summary row. */
export function countByStatus(buses = []) {
  const counts = { running: 0, stopped: 0, offline: 0 };
  for (const b of buses) counts[BUS_STATUSES.includes(b.status) ? b.status : 'offline'] += 1;
  return counts;
}

/** Running first, then stopped, then offline; by plate within each. */
export function sortBuses(buses = []) {
  const rank = { running: 0, stopped: 1, offline: 2 };
  return [...buses].sort((a, b) => (rank[a.status] ?? 3) - (rank[b.status] ?? 3) || a.plateNumber.localeCompare(b.plateNumber));
}
