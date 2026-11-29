import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { HomeHeader } from '../../../components/ui/Header.jsx';
import { Section, Rail } from '../../../components/ui/Section.jsx';
import { Skeleton } from '../../../components/ui/Skeleton.jsx';
import { ErrorState } from '../../../components/ui/ErrorState.jsx';
import { useLocationContext } from '../../../app/providers/LocationProvider.jsx';
import { BusinessPickTile, BusinessRailCard, BusinessRoundTile } from '../../businesses/components/BusinessTiles.jsx';
import { HeroCarousel } from '../components/HeroCarousel.jsx';
import { TenaliBannerCarousel } from '../components/TenaliBannerCarousel.jsx';
import { HappeningSection, mixHappening } from '../components/HappeningSection.jsx';
import { TodayInTenali } from '../components/TodayInTenali.jsx';
import { CommunityCarousel } from '../components/CommunityCarousel.jsx';
import { FeatureGrid } from '../components/FeatureGrid.jsx';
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
    <div className="border-t border-line px-4 pb-4 pt-4" aria-busy="true" aria-label={label}>
      <Skeleton className="mb-3 h-5 w-40" />
      <div className="flex gap-3 overflow-hidden">
        <Skeleton className="h-[112px] w-[72%] shrink-0 rounded-2xl" />
        <Skeleton className="h-[112px] w-[72%] shrink-0 rounded-2xl" />
      </div>
    </div>
  );
}

/**
 * Home: compact app bar, the Tenali banners, eight personalised feature
 * shortcuts, then "From the Community", Today in Tenali (notices and news
 * headlines), nearby businesses, What's Happening (events and offers),
 * popular restaurants and verified businesses.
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
  const nearbyTitle =
    d?.nearby.mode === 'near' ? t('home.nearbyTitle') : d?.nearby.mode === 'area' ? t('home.nearbyArea', { area: d.nearby.area }) : t('home.popularTitle');
  // News is shown once, as headlines in Today in Tenali; What's Happening is events and offers.
  const happening = useMemo(() => (d ? mixHappening({ events: d.events, offers: d.offers }) : []), [d]);

  return (
    <>
      {/* The Tenali banners overlap the bottom of the app bar. */}
      <HomeHeader />
      <TenaliBannerCarousel />
      {/* Pinned highlights, only when there are some (no placeholder, so nothing jumps). */}
      {d?.banner?.length > 0 && <HeroCarousel items={d.banner} className="mt-3" />}

      <FeatureGrid />

      <div className="page-wide mt-5 flex flex-col">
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

            <div className="border-t border-line pb-4 pt-4">
              <TodayInTenali today={d.today} news={d.news} />
            </div>

            {d.nearby?.items?.length > 0 && (
              <Section band="line" id="home-nearby" title={nearbyTitle} subtitle={t('home.nearbySubtitle')} to="/businesses">
                <Rail label={nearbyTitle} className="pb-2">
                  {d.nearby.items.map((b) => (
                    <li key={b.id} className="w-[clamp(15rem,70vw,17rem)] shrink-0 snap-start">
                      <BusinessRailCard business={b} />
                    </li>
                  ))}
                </Rail>
              </Section>
            )}

            {happening.length > 0 && (
              <div className="border-t border-line pb-4 pt-4">
                <HappeningSection items={happening} />
              </div>
            )}

            {d.food?.length > 0 && (
              <Section band="line" id="home-food" title={t('home.foodTitle')} subtitle={t('home.foodSubtitle')} to="/food?sort=rating">
                <Rail label={t('home.foodTitle')}>
                  {d.food.map((b) => (
                    <li key={b.id} className="snap-start">
                      <BusinessPickTile business={b} />
                    </li>
                  ))}
                </Rail>
              </Section>
            )}

            {d.featured?.length > 0 && (
              <Section band="line" id="home-featured" title={t('home.featuredTitle')} subtitle={t('home.featuredSubtitle')} to="/businesses?isVerified=true">
                <Rail label={t('home.featuredTitle')}>
                  {d.featured.map((b) => (
                    <li key={b.id} className="snap-start">
                      <BusinessRoundTile business={b} />
                    </li>
                  ))}
                </Rail>
              </Section>
            )}
          </>
        )}
      </div>
    </>
  );
}
