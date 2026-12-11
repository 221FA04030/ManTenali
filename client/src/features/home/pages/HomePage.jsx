import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { HomeHeader } from '../../../components/ui/Header.jsx';
import { Skeleton } from '../../../components/ui/Skeleton.jsx';
import { ErrorState } from '../../../components/ui/ErrorState.jsx';
import { useLocationContext } from '../../../app/providers/LocationProvider.jsx';
import { TopBanner } from '../components/TopBanner.jsx';
import { Greeting } from '../components/Greeting.jsx';
import { CommunityCarousel } from '../components/CommunityCarousel.jsx';
import { FeatureGrid } from '../components/FeatureGrid.jsx';
import { FoodDrinksSection, HomeServicesSection } from '../components/CategoryRails.jsx';
import { HousingRowSection } from '../../housing/components/HousingRow.jsx';
import { BikeRentsSection, CarRentsSection } from '../../vehicles/components/HomeRentalRails.jsx';
import { RecentListingsSection } from '../components/RecentListings.jsx';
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

/** A section-sized placeholder while GET /home loads (heading bar and a row of cards). */
function SectionSkeleton({ label }) {
  return (
    <div className="px-4 pb-4 pt-5" aria-busy="true" aria-label={label}>
      <Skeleton className="mb-3 h-5 w-40" />
      <div className="flex gap-3 overflow-hidden">
        <Skeleton className="h-[150px] w-[70%] shrink-0 rounded-card" />
        <Skeleton className="h-[150px] w-[70%] shrink-0 rounded-card" />
      </div>
    </div>
  );
}

/**
 * Home, in the order people use it: the header (menu, name, account) with search, the greeting,
 * live offers, the feature shortcuts, the one product feed "OLX – Recently Added" (the newest approved OLX ads,
 * GET /marketplace/recent), the community posts ticker (from GET /home), then Hostels & Rentals, Food & Drinks
 * (seven food categories), Home Repairs & Services, and opportunities. Removed in December 2026: Campus News, Notices, "Today in Tenali",
 * Happening at Vignan (event cards and banners), the highlights carousel, What's Happening and the
 * Campus services card; events stay one tap away (shortcut, menu, Discover). The community ticker
 * was restored under the shortcuts (Dec 2026); Community is also a bottom-navigation tab.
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
        {/* The one product feed on Home: OLX – Recently Added (real, approved ads), right under the shortcuts. */}
        <RecentListingsSection />

        <div className="page-wide mt-2 flex flex-col">
          {/* Community (right-to-left ticker), then the discovery rows: Hostels & Rentals, Food & Drinks,
              Home Repairs & Services. The rows need nothing from GET /home, so they show while it loads (or if it fails). */}
          {feed.isPending ? (
            <>
              {slow && (
                <p role="status" className="mx-4 mb-3 rounded-xl bg-surface-soft px-3 py-2 text-[13px] text-meta ring-1 ring-line">
                  {t('home.slowServer')}
                </p>
              )}
              <SectionSkeleton label={t('home.communityTitle')} />
            </>
          ) : feed.isError ? (
            <div className="page-pad border-t border-line pt-4">
              <ErrorState error={feed.error} onRetry={() => feed.refetch()} />
            </div>
          ) : (
            <CommunityCarousel posts={d.community ?? []} />
          )}
          <HousingRowSection />
          {/* Car Rents and Bike Rents: newest approved rent ads, each its own row (same API as Bike & Car Rentals). */}
          <CarRentsSection />
          <BikeRentsSection />
          <FoodDrinksSection />
          <HomeServicesSection />
        </div>
      </div>
    </>
  );
}
