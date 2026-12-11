import { useSyncExternalStore } from 'react';

/**
 * What this person looked at and asked about, kept on this device only (localStorage):
 *   viewed     the last ads they opened (newest first), used only to pick categories for
 *              "Recommended for you" (it is never listed: "Recently viewed" was removed, Dec 2026)
 *   enquiries  ads whose seller they contacted or made an offer to ("My enquiries")
 * Each entry is a copy of the ad card at that time; opening it shows the live ad.
 * Nothing here is sent to the server except category keys for recommendations.
 */
const KEYS = { viewed: 'mv.market.viewed', enquiries: 'mv.market.enquiries' };
const LIMITS = { viewed: 20, enquiries: 50 };
const listeners = new Set();
const cache = {};
const EMPTY = [];

/** The stored list; the same array while the stored text is unchanged (useSyncExternalStore needs that). */
function read(kind) {
  let raw = null;
  try {
    raw = window.localStorage.getItem(KEYS[kind]);
  } catch {
    raw = null;
  }
  const hit = cache[kind];
  if (hit && hit.raw === raw) return hit.list;
  let list = [];
  try {
    const parsed = JSON.parse(raw ?? '[]');
    if (Array.isArray(parsed)) list = parsed.filter((x) => x && typeof x.id === 'string');
  } catch {
    list = [];
  }
  cache[kind] = { raw, list };
  return list;
}

function write(kind, list) {
  let raw = JSON.stringify(list);
  try {
    window.localStorage.setItem(KEYS[kind], raw);
  } catch {
    raw = null; // storage full or blocked: keep it for this visit only
  }
  cache[kind] = { raw: raw ?? '__memory__', list };
  listeners.forEach((fn) => fn());
}

/** The card fields worth keeping (no contact details). */
function snapshot(l) {
  return {
    id: l.id,
    title: l.title,
    price: l.price ?? null,
    priceUnit: l.priceUnit,
    listingType: l.listingType,
    negotiable: Boolean(l.negotiable),
    condition: l.condition ?? null,
    category: l.category,
    subcategory: l.subcategory,
    displayCategory: l.displayCategory ?? l.category,
    image: l.image ?? l.images?.[0] ?? null,
    location: { area: l.location?.area },
    postedAt: l.postedAt,
  };
}

function remember(kind, listing, extra = {}) {
  if (!listing?.id) return;
  const entry = { ...snapshot(listing), ...extra, at: new Date().toISOString() };
  write(kind, [entry, ...read(kind).filter((x) => x.id !== listing.id)].slice(0, LIMITS[kind]));
}

export const rememberViewed = (listing) => remember('viewed', listing);
/** `how`: 'contact' (asked for the number) or 'offer' (with the amount offered). */
export const rememberEnquiry = (listing, how, offer) => remember('enquiries', listing, { how, ...(offer ? { offer } : {}) });
export const forgetAll = (kind) => write(kind, []);

/** Category keys of recently viewed ads, most viewed first (at most 5). */
export function viewedCategories(list = read('viewed')) {
  const counts = new Map();
  for (const l of list) {
    const k = l.displayCategory ?? l.category;
    if (k) counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k).slice(0, 5);
}

const subscribe = (fn) => {
  listeners.add(fn);
  const onStorage = (e) => {
    if (e.key === null || Object.values(KEYS).includes(e.key)) fn();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(fn);
    window.removeEventListener('storage', onStorage);
  };
};

/** The list for `kind` ('viewed' or 'enquiries'), updating when it changes (in any tab). */
export function useMarketMemory(kind) {
  return useSyncExternalStore(subscribe, () => read(kind), () => EMPTY);
}
