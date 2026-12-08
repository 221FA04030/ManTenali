import { ENGAGEMENT as CFG, HOME_FEATURES, HOME_FEATURE_KEYS, BUSINESS_DETAIL } from '../../../config/features.js';
import { applyEvent } from './scoring.js';

/**
 * Which Home features this person uses, for the personalised shortcut order.
 * Kept on this device only (localStorage), separately for each signed-in
 * account and for signed-out use: no extra API calls and no backend service.
 * Only feature keys, decayed scores, times and an opaque session id are kept.
 */
const STORE = {
  scores: (owner) => `mt.engagement.${owner}`,
  session: 'mt.engagement.session',
  order: (owner) => `mt.homeOrder.${owner}`,
};

function read(key) {
  try {
    return JSON.parse(window.localStorage.getItem(key));
  } catch {
    return null;
  }
}
function write(key, value) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage full or blocked: scores just are not remembered */
  }
}

const randomId = () =>
  globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;

/** The current usage session; a new one starts after CFG.sessionIdleMs without use. */
export function currentSession(now = Date.now()) {
  const saved = read(STORE.session);
  const session = !saved || now - saved.lastActive > CFG.sessionIdleMs ? { id: randomId(), lastActive: now } : { ...saved, lastActive: now };
  write(STORE.session, session);
  return session;
}

/* ----------------------------- state ----------------------------- */

let snapshot = { owner: null, features: {} };
const listeners = new Set();
function emit(next) {
  snapshot = next;
  listeners.forEach((l) => l());
}
export const subscribe = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
export const getSnapshot = () => snapshot;

const lastOpen = new Map();
const seenActions = new Set();
let listingContext = null;

/** Switch to a signed-in user's scores (userId) or the signed-out ones (null). */
export function setEngagementOwner(userId) {
  const owner = userId ? `user.${userId}` : 'anon';
  if (snapshot.owner === owner) return;
  listingContext = null;
  emit({ owner, features: read(STORE.scores(owner))?.features ?? {} });
}

/* ----------------------------- tracking ----------------------------- */

/**
 * Count one meaningful use of a feature: 'open' (its main list) or 'action'
 * (an item in it). Opening the same feature again within CFG.repeatOpenMs, and
 * the same item twice in a session, are ignored. Returns whether it counted.
 */
export function trackFeature(feature, type = 'open', ref = '') {
  if (!HOME_FEATURE_KEYS.has(feature) || !snapshot.owner) return false;
  const now = Date.now();
  const session = currentSession(now);
  if (type === 'open') {
    const last = lastOpen.get(feature);
    if (last && now - last < CFG.repeatOpenMs) return false;
    lastOpen.set(feature, now);
  } else {
    const key = `${session.id}|${feature}|${ref}`;
    if (seenActions.has(key)) return false;
    seenActions.add(key);
  }
  const features = applyEvent(snapshot.features, { feature, type, sessionId: session.id, now }, CFG);
  emit({ ...snapshot, features });
  write(STORE.scores(snapshot.owner), { features });
  return true;
}

function listingFeature(pathname, params, categories) {
  if (pathname === '/businesses') {
    const categoryId = params.get('categoryId');
    if (categoryId) {
      const c = categories?.find((x) => x.id === categoryId && !x.parentId);
      return (c && HOME_FEATURES.find((f) => f.categorySlug === c.slug)?.key) || null;
    }
    return params.get('kind') === 'service' ? 'services' : 'businesses';
  }
  return HOME_FEATURES.find((f) => f.listing?.path === pathname && !f.listing.params)?.key ?? null;
}

/**
 * Count a page visit: a feature's main list is an 'open'; an item page is an
 * 'action' (a business counts for the list it was opened from, e.g. Education).
 */
export function trackLocation(pathname, search = '', categories = null) {
  const listing = listingFeature(pathname, new URLSearchParams(search), categories);
  if (listing) {
    listingContext = listing;
    return trackFeature(listing, 'open');
  }
  const detail = HOME_FEATURES.find((f) => f.detail?.test(pathname));
  if (detail) return trackFeature(detail.key, 'action', pathname);
  if (BUSINESS_DETAIL.test(pathname)) {
    const from = HOME_FEATURES.find((f) => f.key === listingContext && f.businessDetail);
    return trackFeature(from?.key ?? 'businesses', 'action', pathname);
  }
  return false;
}

/* ----------------------------- Home order ----------------------------- */

/** Keep the registry's keys only, and add any new feature at the end. */
export function completeOrder(keys) {
  const valid = (keys ?? []).filter((k) => HOME_FEATURE_KEYS.has(k));
  return [...new Set([...valid, ...HOME_FEATURES.map((f) => f.key)])];
}

/** The order saved for this session, if it is still fresh. */
export function savedOrder(owner, now = Date.now()) {
  const saved = read(STORE.order(owner));
  const sessionId = currentSession(now).id;
  if (!saved || saved.sessionId !== sessionId || now - saved.at > CFG.reorderAfterMs) return null;
  return completeOrder(saved.keys);
}

/**
 * Home's shortcut order for this session: recalculated only in a new session
 * or after CFG.reorderAfterMs, never while someone is using the grid.
 */
export function sessionOrder(owner, rank, now = Date.now()) {
  const kept = savedOrder(owner, now);
  if (kept) return kept;
  const keys = completeOrder(rank());
  write(STORE.order(owner), { sessionId: currentSession(now).id, at: now, keys });
  return keys;
}

/** Tests only: forget everything held in memory. */
export function resetEngagementForTests() {
  lastOpen.clear();
  seenActions.clear();
  listingContext = null;
  snapshot = { owner: null, features: {} };
}
