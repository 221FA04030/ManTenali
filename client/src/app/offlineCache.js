import { dehydrate, hydrate } from '@tanstack/react-query';
import { storage } from '../lib/storage.js';

/**
 * Offline reading: the public content a person has already opened (news,
 * events, offers, businesses, marketplace ads, categories) is saved on the
 * device, so the same pages still show after the app restarts without a
 * connection. On the next online visit everything is re-requested (saved data
 * counts as stale).
 *
 * Only PUBLIC queries are saved: never sign-in state, anything "mine", saved
 * items, admin lists, search, or community posts (they carry the viewer's own
 * likes). The key shares the `mt.cache.` prefix of lib/persistedCache.js, so
 * logout (clearCaches) removes it too.
 */
const KEY = 'mt.cache.queries';
const VERSION = 1;
const MAX_AGE_MS = 3 * 24 * 60 * 60 * 1000;
const MAX_BYTES = 1_500_000; // localStorage is ~5 MB; leave room for everything else
const SAVE_DELAY_MS = 2_000;

const PUBLIC = {
  businesses: ['list', 'detail'],
  events: ['list', 'detail'],
  news: ['list', 'detail'],
  offers: ['feed', 'detail', 'business'],
  market: ['categories', 'home', 'list', 'detail'],
  categories: null, // every key under it is public
};

export function isPublicQuery(queryKey) {
  const [root, part] = queryKey;
  if (!(root in PUBLIC)) return false;
  return PUBLIC[root] === null || PUBLIC[root].includes(part);
}

/** Put saved public content back into the cache (call once, before the first render). */
export function restoreOfflineCache(client, now = Date.now()) {
  const saved = storage.get(KEY);
  if (!saved || saved.v !== VERSION || typeof saved.at !== 'number' || now - saved.at > MAX_AGE_MS) return;
  try {
    hydrate(client, saved.state);
  } catch {
    storage.remove(KEY);
  }
}

/** Keep the saved copy up to date as public queries succeed. Returns an unsubscribe function. */
export function persistOfflineCache(client) {
  let timer = null;
  const save = () => {
    timer = null;
    const state = dehydrate(client, { shouldDehydrateQuery: (q) => q.state.status === 'success' && isPublicQuery(q.queryKey) });
    const json = JSON.stringify({ v: VERSION, at: Date.now(), state });
    if (json.length > MAX_BYTES) return; // too big to keep: skip rather than fill the device storage
    try {
      window.localStorage.setItem(KEY, json);
    } catch {
      /* quota or private mode: offline copies are a bonus, not required */
    }
  };
  const unsubscribe = client.getQueryCache().subscribe((event) => {
    if (event.type !== 'updated' || event.action?.type !== 'success' || !isPublicQuery(event.query.queryKey)) return;
    if (!timer) timer = setTimeout(save, SAVE_DELAY_MS);
  });
  return () => {
    unsubscribe();
    if (timer) clearTimeout(timer);
  };
}
