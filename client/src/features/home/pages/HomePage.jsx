import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { HomeHeader } from '../../../components/ui/Header.jsx';
import { Skeleton } from '../../../components/ui/Skeleton.jsx';
import { ErrorState } from '../../../components/ui/ErrorState.jsx';
import { useLocationContext } from '../../../app/providers/LocationProvider.jsx';
import { HeroCarousel } from '../components/HeroCarousel.jsx';
import { EventSpotlight, spotlightEvents } from '../components/EventSpotlight.jsx';
import { Greeting } from '../components/Greeting.jsx';
import { QuickActions } from '../components/QuickActions.jsx';
import { HappeningSection, mixHappening } from '../components/HappeningSection.jsx';
import { TodayInTenali } from '../components/TodayInTenali.jsx';
import { CommunityCarousel } from '../components/CommunityCarousel.jsx';
import { FeatureGrid } from '../components/FeatureGrid.jsx';
import { BusinessSupport } from '../components/BusinessSupport.jsx';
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
 * Home: compact header (name, area, notices, account) with the search bar, a
 * greeting, seven personalised feature shortcuts and More, the lead section
 * (upcoming events in Tenali, or the Tenali places when there are none), then
 * Community Buzz, Today in Tenali (notices and news headlines), What's
 * Happening (events and offers) and the Business Support card. The business directory
 * and food features were removed.
 *
 * The bar, banners and shortcuts need no data and show at once. Everything
 * below comes from one GET /home request (cached for a minute); while it loads
 * each section shows its own light placeholder, and if it fails only those
 * sections show a retry. Empty sections are hidden (Community and Today in
 * Tenali say so instead). Real data only.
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
    () => (d?.banner ?? []).filter((b) => !(leadEvents.length && b.type === 'event')),
    [d, leadEvents],
  );
  // News is shown once, as headlines in Today in Tenali; What's Happening is events and offers.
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
      <QuickActions />
      <FeatureGrid />
      {/* Upcoming events when Tenali has some; otherwise the Tenali places postcard. */}
      <EventSpotlight events={feed.isError ? [] : d?.events} loading={feed.isPending} />
      {/* Pinned highlights, only when there are some (no placeholder, so nothing jumps). */}
      {banner.length > 0 && <HeroCarousel items={banner} className="mt-5" />}

      <div className="page-wide mt-2 flex flex-col">
        {feed.isPending ? (
          <>
            {slow && (
              <p role="status" className="mx-4 mb-3 rounded-xl bg-surface-soft px-3 py-2 text-[13px] text-meta ring-1 ring-line">
                {t('home.slowServer')}
              </p>
            )}
            <SectionSkeleton label={t('home.communityTitle')} />
            <SectionSkeleton label={t('home.todayTitle')} />
          </>
        ) : feed.isError ? (
          <div className="page-pad border-t border-line pt-4">
            <ErrorState error={feed.error} onRetry={() => feed.refetch()} />
          </div>
        ) : (
          <>
            {/* Community comes straight after the shortcuts. */}
            <CommunityCarousel posts={d.community ?? []} />

            <div className="pb-3 pt-5">
              <TodayInTenali today={leadEvents.length ? { ...d.today, nextEvent: null } : d.today} news={d.news} />
            </div>

            {happening.length > 0 && (
              <div className="pb-1 pt-5">
                <HappeningSection items={happening} />
              </div>
            )}
          </>
        )}
        <BusinessSupport />
      </div>
      </div>
    </>
  );
}
