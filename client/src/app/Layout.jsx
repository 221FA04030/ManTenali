import { Suspense, useEffect, useRef, useState } from 'react';
import { Outlet, ScrollRestoration, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { BottomNav } from '../components/ui/BottomNav.jsx';
import { SideNav } from '../components/ui/SideNav.jsx';
import { useMediaQuery } from '../lib/useMediaQuery.js';
import { MenuDrawer } from '../components/ui/MenuDrawer.jsx';
import { PageLoader } from '../components/ui/GreenAppleLoader.jsx';
import { pageLoads } from './lazyPage.js';
import { OfflineBanner } from '../components/ui/OfflineBanner.jsx';
import { RefreshIndicator } from '../components/ui/RefreshIndicator.jsx';
import { ErrorBoundary } from './ErrorBoundary.jsx';
import { useEngagementTracking } from '../features/home/engagement/useFeatureEngagement.js';

/**
 * Shown while a page's code downloads (usually already prefetched). It appears
 * only after a short moment, so quick loads don't flash a loader.
 */
function PageFallback() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setShow(true), 180);
    return () => clearTimeout(id);
  }, []);
  // While this loader is on screen the top "Loading page..." pill stays hidden.
  useEffect(() => pageLoads.fallbackShown(), []);
  return show ? <PageLoader /> : <div className="min-h-[40vh]" aria-busy="true" />;
}

/** App frame: mobile-first column, drawer, always-visible bottom navigation. */
// Pages laid out flat on white, like the reference (Home, directory, offers, search).
const FLAT_PAGES = /^\/($|businesses|offers|search)/;
// Feature pages on the dark blue + violet theme (styles/index.css, .mt-dark). Home,
// the drawer, the desktop rail and the bottom bar stay light: they sit outside it.
const DARK_PAGES = /^\/(marketplace|community|news|businesses|offers|manage)(\/|$)/;

/**
 * A short fade-and-rise as each new page arrives (Web Animations, so nothing
 * remounts and no state is lost). Skipped for people who prefer reduced motion.
 */
function usePageEnter(pathname) {
  const ref = useRef(null);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const el = ref.current;
    if (!el?.animate || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    el.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], {
      duration: 220,
      easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)',
    });
  }, [pathname]);
  return ref;
}

export function Layout() {
  const { t } = useTranslation();
  const location = useLocation();
  const mainRef = usePageEnter(location.pathname);
  const flat = FLAT_PAGES.test(location.pathname);
  // Home sits on the pale page colour so its white cards stand out.
  const dark = DARK_PAGES.test(location.pathname);
  const page = dark ? 'mt-dark' : location.pathname === '/' ? 'bg-surface-soft' : flat ? 'bg-white' : 'bg-mint-page';
  useEffect(() => {
    document.documentElement.classList.toggle('mt-dark-root', dark);
    return () => document.documentElement.classList.remove('mt-dark-root');
  }, [dark]);
  useEngagementTracking(); // personalised Home shortcuts: which features are used on this device
  // Wide screens get the reference's left sidebar instead of the bottom bar.
  const desktop = useMediaQuery('(min-width: 1024px)');
  return (
    <div className={`min-h-dvh ${dark ? 'mt-dark-frame' : page} ${desktop ? 'pl-64' : ''}`}>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-[70] focus:rounded-lg focus:bg-white focus:px-3 focus:py-2"
      >
        {t('app.skipToContent')}
      </a>
      <div className={`mx-auto min-h-dvh max-w-app md:max-w-shell ${desktop ? 'pb-10' : 'pb-nav'} ${page}`}>
        <main id="main" ref={mainRef}>
          <ErrorBoundary resetKey={location.pathname}>
            <Suspense fallback={<PageFallback />}>
              <Outlet />
            </Suspense>
          </ErrorBoundary>
        </main>
      </div>
      <MenuDrawer />
      <OfflineBanner />
      <RefreshIndicator />
      {desktop ? <SideNav /> : <BottomNav />}
      {/* New pages open at the top; Back returns to where you were. */}
      <ScrollRestoration />
    </div>
  );
}
