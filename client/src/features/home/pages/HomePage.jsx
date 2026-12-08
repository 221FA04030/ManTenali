import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { HomeHeader } from '../../../components/ui/Header.jsx';
import { Skeleton } from '../../../components/ui/Skeleton.jsx';
import { ErrorState } from '../../../components/ui/ErrorState.jsx';
import { useLocationContext } from '../../../app/providers/LocationProvider.jsx';
import { HeroCarousel } from '../components/HeroCarousel.jsx';
import { EventSpotlight, spotlightEvents } from '../components/EventSpotlight.jsx';
import { TopBanner } from '../components/TopBanner.jsx';
import { Greeting } from '../components/Greeting.jsx';
import { OpportunitiesSection } from '../components/OpportunitiesSection.jsx';
import { HappeningSection, mixHappening } from '../components/HappeningSection.jsx';
import { CommunityCarousel } from '../components/CommunityCarousel.jsx';
import { FeatureGrid } from '../components/FeatureGrid.jsx';
import { BusinessSupport } from '../components/BusinessSupport.jsx';
import { HomeServicesSection, LocalOlxSection } from '../components/CategoryRails.jsx';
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
 * live offers, the feature shortcuts, then the community feed (from GET /home), Hostels & Rentals,
 * Local OLX (marketplace categories), Home Repairs & Services, upcoming events (or the campus
 * banners when there are none), pinned highlights, opportunities, offers and events, and the
 * campus services card. (Campus News, Notices and "Today in Tenali" were removed in December 2026.)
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
  // Upcoming events lead Home (in place of the Tenali places) when there are any;
  // then they are not repeated in What's Happening, which keeps the offers.
  const leadEvents = useMemo(() => (d ? spotlightEvents(d.events) : []), [d]);
  const banner = useMemo(
    // Offers lead the top banner, so the highlights below keep pinned opportunities and events.
    () => (d?.banner ?? []).filter((b) => b.type !== 'offer' && !(leadEvents.length && b.type === 'event')),
    [d, leadEvents],
  );
  // What's Happening is events and offers.
  const happening = useMemo(
    () => (d ? mixHappening({ events: leadEvents.length ? [] : d.events, offers: d.offers }) : []),
    [d, leadEvents],
  );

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
          {/* Community, Hostels & Rentals, Local OLX, Home Repairs & Services. The last three need
              nothing from GET /home, so they show while it loads (or if it fails). */}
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
          <LocalOlxSection />
          <HomeServicesSection />
          {/* Upcoming campus events; the campus banners when there are none. */}
          <EventSpotlight events={feed.isError ? [] : d?.events} loading={feed.isPending} />
          {banner.length > 0 && <HeroCarousel items={banner} className="mt-5" />}
          <OpportunitiesSection />
          {!feed.isPending && !feed.isError && happening.length > 0 && (
            <div className="pb-1 pt-5">
              <HappeningSection items={happening} />
            </div>
          )}
          <BusinessSupport />
        </div>
      </div>
    </>
  );
}
