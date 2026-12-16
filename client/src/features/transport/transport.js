/**
 * Campus Transport opens the existing Where Is My Bus passenger app inside Mana Vignan
 * (WhereIsMyBusPage frames it). Where Is My Bus stays the one place for buses, routes,
 * driver GPS, ETAs and its map; nothing of it is copied here.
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

/**
 * Its passenger home in embedded mode (it hides its own bottom bar; Mana Vignan's stays)
 * and in the app's language.
 */
export function wimbEmbedUrl(lang) {
  const u = new URL('/', WIMB_URL);
  u.searchParams.set('embed', 'mana-vignan');
  u.searchParams.set('lang', String(lang).startsWith('te') ? 'te' : 'en');
  return u.toString();
}
