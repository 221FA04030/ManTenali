import { storage } from './storage.js';

/**
 * Last-known copies of a few public, first-screen API responses (the Home feed
 * and the business categories), kept in localStorage so a repeat visit can show
 * them at once while fresh data loads (stale-while-revalidate). Entries carry
 * the time they were saved (copies older than a week are ignored). Cleared on logout.
 */
const PREFIX = 'mt.cache.';
const VERSION = 1;
/** Older copies are not shown (they would be too out of date to be useful). */
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export function readCache(key, now = Date.now()) {
  const saved = storage.get(PREFIX + key);
  if (!saved || saved.v !== VERSION || typeof saved.at !== 'number' || now - saved.at > MAX_AGE_MS) return null;
  return saved;
}

export function writeCache(key, data) {
  storage.set(PREFIX + key, { v: VERSION, at: Date.now(), data });
}

/** Forget every saved copy (logout: they may include the person's own like state). */
export function clearCaches() {
  try {
    const keys = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const k = window.localStorage.key(i);
      if (k?.startsWith(PREFIX)) keys.push(k);
    }
    keys.forEach((k) => window.localStorage.removeItem(k));
  } catch {
    /* storage blocked: nothing saved */
  }
}

/**
 * React Query options that start from the saved copy (if any) and save every
 * fresh response. The saved copy is marked stale (`initialDataUpdatedAt: 0`),
 * so it is shown immediately and always re-requested when the app opens.
 */
export function persisted(key, fetcher) {
  const saved = readCache(key);
  return {
    queryFn: async (ctx) => {
      const data = await fetcher(ctx);
      writeCache(key, data);
      return data;
    },
    ...(saved ? { initialData: saved.data, initialDataUpdatedAt: 0 } : {}),
  };
}
