import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FeatureListHeader, FeaturePage } from '../../../components/ui/FeatureList.jsx';
import { Skeleton } from '../../../components/ui/Skeleton.jsx';
import { useMediaQuery } from '../../../lib/useMediaQuery.js';
import { wimbEmbedUrl } from '../transport.js';
import { useWimbSso } from '../useWimbSso.js';

/**
 * /transport/where-is-my-bus - the Where Is My Bus passenger app, shown inside Mana Vignan
 * under its header and above its bottom bar: available buses, From / To route search, a bus's
 * live position on its map, next stop, ETA and stop timeline, all from that app and its API
 * (live over its own socket). The frame may not navigate Mana Vignan itself or open pop-ups,
 * so people stay in the app. Students are signed in to it through this app (useWimbSso), never
 * by a second sign-in form.
 */
export default function WhereIsMyBusPage() {
  const { t, i18n } = useTranslation();
  const [loaded, setLoaded] = useState(false);
  const [src] = useState(() => wimbEmbedUrl(i18n.language)); // fixed: a language switch must not reload the map
  const frameRef = useRef(null);
  useWimbSso(frameRef);
  const desktop = useMediaQuery('(min-width: 1024px)');
  // The header (64px plus its top inset) above; below, the space Layout keeps for the bottom
  // bar on phones (.pb-nav) or its desktop bottom padding (pb-10).
  const header = '64px - max(env(safe-area-inset-top), 8px)';
  const height = desktop ? `calc(100dvh - ${header} - 2.5rem)` : `calc(100dvh - ${header} - 6.25rem - env(safe-area-inset-bottom))`;
  return (
    <FeaturePage>
      <FeatureListHeader title={t('transport.wimb.title')} backTo="/transport" />
      <div className="page-wide px-2 sm:px-4">
        <div className="relative overflow-hidden rounded-[20px] bg-white shadow-[0_2px_14px_rgba(23,32,51,0.08)] ring-1 ring-black/[0.03]" style={{ height }}>
          {!loaded && (
            <div className="absolute inset-0 flex flex-col gap-3 p-4" aria-busy="true" aria-label={t('transport.wimb.loading')}>
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-32 w-full" />
              <Skeleton className="h-14 w-full" />
              <Skeleton className="h-14 w-full" />
              <Skeleton className="h-24 w-full" />
            </div>
          )}
          <iframe
            ref={frameRef}
            src={src}
            title={t('transport.wimb.frameTitle')}
            onLoad={() => setLoaded(true)}
            allow="geolocation"
            sandbox="allow-scripts allow-same-origin allow-forms"
            referrerPolicy="strict-origin"
            className="h-full w-full border-0"
            style={{ visibility: loaded ? 'visible' : 'hidden' }}
          />
        </div>
      </div>
    </FeaturePage>
  );
}
