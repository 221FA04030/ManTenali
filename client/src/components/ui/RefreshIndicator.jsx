import { useEffect, useState, useSyncExternalStore } from 'react';
import { useIsFetching } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { AppleIcon } from './GreenAppleLoader.jsx';
import { pageLoads } from '../../app/lazyPage.js';

/** Only refreshes of data already on screen (first loads show skeletons instead). */
const refreshing = { predicate: (q) => q.state.data !== undefined && q.state.fetchStatus === 'fetching' };
const SHOW_AFTER_MS = 600;
const PAGE_AFTER_MS = 180;

/**
 * A small pill at the top with the green apple:
 * - "Loading page..." while the next page's code downloads after a tap (the old page
 *   stays on screen during the navigation), shown after PAGE_AFTER_MS;
 * - "Updating..." while data that is already shown is refreshed in the background
 *   (for example the saved Home feed on a repeat visit), shown after SHOW_AFTER_MS.
 * Quick ones stay invisible.
 */
export function RefreshIndicator() {
  const { t } = useTranslation();
  const refreshingData = useIsFetching(refreshing) > 0;
  const loadingPage = useSyncExternalStore(pageLoads.subscribe, pageLoads.getSnapshot);
  const busy = loadingPage || refreshingData;
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (!busy) {
      setShow(false);
      return undefined;
    }
    const id = setTimeout(() => setShow(true), loadingPage ? PAGE_AFTER_MS : SHOW_AFTER_MS);
    return () => clearTimeout(id);
  }, [busy, loadingPage]);
  if (!show) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      className="mt-fade-in pointer-events-none fixed left-1/2 top-2 z-[55] flex -translate-x-1/2 items-center gap-2 rounded-full bg-white/95 px-3 py-1.5 text-xs font-semibold text-primary-dark shadow-[0_4px_14px_rgba(31,41,51,0.12)] ring-1 ring-line"
    >
      <AppleIcon size={18} />
      {t(loadingPage ? 'loading.page' : 'loading.refreshing')}
    </div>
  );
}
