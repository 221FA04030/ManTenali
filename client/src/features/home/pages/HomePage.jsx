import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { HomeHeader } from '../../../components/ui/Header.jsx';
import { ErrorState } from '../../../components/ui/ErrorState.jsx';
import { useLocationContext } from '../../../app/providers/LocationProvider.jsx';
import { TopBanner } from '../components/TopBanner.jsx';
import { Greeting } from '../components/Greeting.jsx';
import { OpportunitiesSection } from '../components/OpportunitiesSection.jsx';
import { FeatureGrid } from '../components/FeatureGrid.jsx';
import { FoodDrinksSection, HomeServicesSection, LocalOlxSection } from '../components/CategoryRails.jsx';
import { HousingRowSection } from '../../housing/components/HousingRow.jsx';
import { useHomeFeed } from '../api.js';

const NEAR_ME_KM = 10;
/** After this long without Home's data, say so (a sleeping server can take up to a minute to wake). */
const SLOW_MS = 5000;

/** True once `pending` has lasted SLOW_MS. */
function useSlow(pending) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!pending) {
      setSlow(false);
      return undefined;
    }
    const id = setTimeout(() => setSlow(true), SLOW_MS);
    return () => clearTimeout(id);
  }, [pending]);
  return slow;
}

/**
 * Home, in the order people use it: the header (menu, name, account) with search, the greeting,
 * live offers, the feature shortcuts, then Hostels & Rentals,
 * Local OLX (marketplace categories), Food & Drinks (seven food categories), Home Repairs &
 * Services, and opportunities. Removed in December 2026: Campus News, Notices, "Today in Tenali",
 * Happening at Vignan (event cards and banners), the highlights carousel, What's Happening and the
 * Campus services card; events stay one tap away (shortcut, menu, Discover). The community feed
 * left Home the same month: Community is a bottom-navigation tab.
 *
 * The bar, hero and shortcuts need no data and show at once. While GET /home loads each section
 * shows its own light placeholder; if it fails only those sections show a retry. Empty sections
 * are hidden. Real data only.
 */
export default function HomePage() {
  const { t } = useTranslation();
  const { area, coords } = useLocationContext();
  const params = useMemo(
    () => (coords ? { lat: coords.lat, lng: coords.lng, radiusKm: NEAR_ME_KM } : area ? { area } : {}),
    [coords, area],
  );
  const feed = useHomeFeed(params);
  const slow = useSlow(feed.isPending);
  const d = feed.data;

  return (
    <>
      <HomeHeader />
      {/* One column under the top bar: every section shares the same edges on tablets and laptops. */}
      <div className="page-wide home-column">
        <Greeting />
        {/* Live offers first, then Vignan campus photographs: never empty, even before the feed loads. */}
        <TopBanner offers={feed.isError ? [] : d?.offers} />
        <FeatureGrid />

        <div className="page-wide mt-2 flex flex-col">
          {/* The discovery rows: Hostels & Rentals, Local OLX, Food & Drinks, Home Repairs & Services. They need
              nothing from GET /home (only the offers do), so they show while it loads (or if it fails).
              Community moved to the bottom navigation (Dec 2026). */}
          {feed.isPending
            ? slow && (
                <p role="status" className="mx-4 mb-3 rounded-xl bg-surface-soft px-3 py-2 text-[13px] text-meta ring-1 ring-line">
                  {t('home.slowServer')}
                </p>
              )
            : feed.isError && (
                <div className="page-pad border-t border-line pt-4">
                  <ErrorState error={feed.error} onRetry={() => feed.refetch()} />
                </div>
              )}
          <HousingRowSection />
          <LocalOlxSection />
          <FoodDrinksSection />
          <HomeServicesSection />
          <OpportunitiesSection />
        </div>
      </div>
    </>
  );
}
