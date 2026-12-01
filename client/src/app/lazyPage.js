import { lazy } from 'react';

/**
 * Route-level code splitting with idle prefetch. Every page is its own chunk
 * (`React.lazy`). Pages marked `prefetch` are the ones people open most from
 * Home; their chunks are downloaded once the browser is idle after start-up,
 * so tapping them later shows the page without waiting for its code. Nothing
 * is prefetched on Save-Data or 2G connections.
 */
const prefetchable = [];

export function lazyPage(loader, { prefetch = false } = {}) {
  if (prefetch) prefetchable.push(loader);
  return lazy(loader);
}

let started = false;

export function prefetchPages() {
  if (started || typeof window === 'undefined') return;
  started = true;
  const conn = navigator.connection;
  if (conn && (conn.saveData || /(^|-)2g$/.test(conn.effectiveType ?? ''))) return;
  const queue = [...prefetchable];
  const next = () => {
    const loader = queue.shift();
    if (!loader) return;
    // One chunk per idle period, so prefetching never competes with what the person is doing.
    loader()
      .catch(() => {})
      .finally(() => schedule(next));
  };
  schedule(next);
}

function schedule(fn) {
  if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(fn, { timeout: 4000 });
  else setTimeout(fn, 300);
}
