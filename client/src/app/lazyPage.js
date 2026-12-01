import { lazy } from 'react';

/**
 * Route-level code splitting with prefetch on intent. Every page is its own
 * chunk (`React.lazy`). Pages registered with a `path` start downloading their
 * code the moment someone touches, hovers or focuses a link to them, a moment
 * before the click itself, so the page usually opens without waiting for code.
 *
 * Nothing is fetched just because the browser is idle: on slow phones,
 * downloading and running the code of pages nobody opens costs more than it saves
 * (measured: about 70 KB of extra script and higher Total Blocking Time).
 */
const routes = []; // [{ match: RegExp, loader }]

/*
 * Pages whose code is still downloading while React wants to show them.
 * Navigations run in a React transition, so the old page stays on screen and the
 * Suspense fallback does not appear; RefreshIndicator reads this to show
 * "Loading page..." meanwhile.
 */
let pending = 0;
const listeners = new Set();
// Deferred: React starts a lazy page while rendering, when other components must not update.
const notify = () => queueMicrotask(() => listeners.forEach((l) => l()));
let fallbacks = 0; // page loaders on screen (Layout's Suspense fallback)
export const pageLoads = {
  subscribe(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  /** True while a page's code is pending and no page loader is already showing it. */
  getSnapshot: () => pending > 0 && fallbacks === 0,
  /** Layout's page loader calls this while it is visible (one loader at a time). */
  fallbackShown() {
    fallbacks += 1;
    notify();
    return () => {
      fallbacks -= 1;
      notify();
    };
  },
};

export function lazyPage(loader, { path } = {}) {
  if (path) routes.push({ match: path, loader });
  // React calls this only when it needs the page (prefetches call `loader` directly).
  const tracked = () => {
    pending += 1;
    notify();
    return loader().finally(() => {
      pending -= 1;
      notify();
    });
  };
  return lazy(tracked);
}

const started = new Set();

function prefetchFor(pathname) {
  for (const r of routes) {
    if (!started.has(r.loader) && r.match.test(pathname)) {
      started.add(r.loader);
      r.loader().catch(() => started.delete(r.loader));
    }
  }
}

function onIntent(event) {
  const link = event.target instanceof Element ? event.target.closest('a[href]') : null;
  if (!link || link.origin !== window.location.origin) return;
  prefetchFor(link.pathname);
}

let installed = false;

/** Listen (once) for touches, hovers and keyboard focus on in-app links. */
export function prefetchOnIntent() {
  if (installed || typeof document === 'undefined') return;
  installed = true;
  const opts = { capture: true, passive: true };
  document.addEventListener('pointerdown', onIntent, opts);
  document.addEventListener('mouseover', onIntent, opts);
  document.addEventListener('focusin', onIntent, opts);
}
