import { useEffect, useState } from 'react';
import { useIsFetching } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { SpinnerIcon } from './LoadingSpinner.jsx';

/** Only refreshes of data already on screen (first loads show skeletons instead). */
const refreshing = { predicate: (q) => q.state.data !== undefined && q.state.fetchStatus === 'fetching' };
const SHOW_AFTER_MS = 600;

/**
 * A small "Updating..." pill at the top while data that is already shown is being
 * refreshed in the background (for example the saved Home feed on a repeat visit).
 * Appears only when a refresh takes longer than SHOW_AFTER_MS, so quick ones stay invisible.
 */
export function RefreshIndicator() {
  const { t } = useTranslation();
  const busy = useIsFetching(refreshing) > 0;
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (!busy) {
      setShow(false);
      return undefined;
    }
    const id = setTimeout(() => setShow(true), SHOW_AFTER_MS);
    return () => clearTimeout(id);
  }, [busy]);
  if (!show) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      className="mt-fade-in pointer-events-none fixed left-1/2 top-2 z-[55] flex -translate-x-1/2 items-center gap-2 rounded-full bg-white/95 px-3 py-1.5 text-xs font-semibold text-primary-dark shadow-[0_4px_14px_rgba(31,41,51,0.12)] ring-1 ring-line"
    >
      <SpinnerIcon size={14} />
      {t('loading.refreshing')}
    </div>
  );
}
