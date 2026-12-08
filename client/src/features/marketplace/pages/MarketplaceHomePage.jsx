import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Plus, ShoppingBag, Star } from 'lucide-react';
import { useLocationContext } from '../../../app/providers/LocationProvider.jsx';
import { EmptyState } from '../../../components/ui/EmptyState.jsx';
import { ErrorState } from '../../../components/ui/ErrorState.jsx';
import { CardGridSkeleton } from '../../../components/ui/Skeleton.jsx';
import { SmartImage } from '../../../components/ui/SmartImage.jsx';
import { cldUrl } from '../../../lib/cloudinary.js';
import { MarketplaceTopBar } from '../components/MarketplaceTopBar.jsx';
import { MarketplaceCategories } from '../components/MarketplaceCategories.jsx';
import { ListingGrid, ListingRail } from '../components/ListingCard.jsx';
import { useMarketCategories, useMarketHome } from '../api.js';
import { priceLabel } from '../marketUtils.js';
import { useMarketMemory, viewedCategories } from '../marketMemory.js';

function Section({ id, title, note, to, children }) {
  const { t } = useTranslation();
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2.5">
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 id={id} className="font-display text-[18px] font-bold leading-tight tracking-[-0.01em] text-heading sm:text-[20px]">
            {title}
          </h2>
          {note && <p className="mt-0.5 text-[12.5px] text-meta">{note}</p>}
        </div>
        {to && (
          <Link to={to} className="-my-2 inline-flex min-h-tap shrink-0 items-center text-sm font-semibold text-primary hover:underline">
            {t('market.seeAll')}
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}

/** Floating "Post Ad" button, above the bottom navigation on phones. */
export function PostAdButton() {
  const { t } = useTranslation();
  return (
    <Link
      to="/marketplace/create"
      className="fixed bottom-[calc(5.75rem+env(safe-area-inset-bottom))] right-4 z-40 inline-flex min-h-[52px] items-center gap-2 rounded-full bg-primary px-5 text-[15px] font-bold text-white shadow-post transition-colors hover:bg-primary-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 lg:bottom-8 lg:right-8"
    >
      <Plus className="h-5 w-5" aria-hidden="true" />
      {t('market.postAd')}
    </Link>
  );
}

/**
 * Promoted ads, as a sideways strip. Shown only when an admin has featured real ads:
 * there are no made-up banners.
 */
function FeaturedStrip({ items }) {
  const { t, i18n } = useTranslation();
  return (
    <section aria-labelledby="mk-promo">
      <h2 id="mk-promo" className="sr-only">
        {t('market.featuredTitle')}
      </h2>
      <ul className="no-scrollbar -mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4">
        {items.map((l) => (
          <li key={l.id} className="w-[86%] max-w-[26rem] shrink-0 snap-center sm:w-[60%]">
            <Link
              to={`/marketplace/listing/${l.id}`}
              className="flex h-full items-stretch overflow-hidden rounded-card bg-primary-dark text-white ring-1 ring-black/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
            >
              <span className="flex min-w-0 flex-1 flex-col justify-center gap-1 p-3.5">
                <span className="inline-flex w-fit items-center gap-1 rounded bg-amber-400 px-1.5 py-0.5 text-[10.5px] font-bold uppercase tracking-wide text-amber-950">
                  <Star className="h-3 w-3 fill-current" aria-hidden="true" />
                  {t('market.featured')}
                </span>
                <span className="line-clamp-2 text-[15px] font-semibold leading-snug">{l.title}</span>
                <span className="font-display text-[19px] font-bold">{priceLabel(l, t, i18n.language)}</span>
              </span>
              <span className="relative w-[40%] shrink-0 bg-white/10">
                {l.image && <SmartImage src={cldUrl(l.image.url, { w: 320, h: 320 })} alt="" width={320} height={320} className="absolute inset-0 h-full w-full object-cover" />}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * /marketplace - the student marketplace: search, categories, then real ads only:
 * featured (when there are any), recommended, fresh, near you, and recently viewed.
 */
export default function MarketplaceHomePage() {
  const { t } = useTranslation();
  const { area } = useLocationContext();
  const viewed = useMarketMemory('viewed');
  const wanted = useMemo(() => viewedCategories(viewed).sort().join(','), [viewed]);
  const categories = useMarketCategories();
  const home = useMarketHome(area, wanted);
  const d = home.data;

  return (
    <>
      <MarketplaceTopBar />
      <div className="page-wide flex flex-col gap-6 p-4 pb-28">
        {d?.featured?.length > 0 && <FeaturedStrip items={d.featured} />}

        <section aria-labelledby="mk-cats" className="flex flex-col gap-2.5">
          <div className="flex items-end justify-between gap-3">
            <h2 id="mk-cats" className="font-display text-[18px] font-bold leading-tight tracking-[-0.01em] text-heading sm:text-[20px]">
              {t('market.categoriesTitle')}
            </h2>
            <Link to="/marketplace/browse" className="-my-2 inline-flex min-h-tap shrink-0 items-center text-sm font-semibold text-primary hover:underline">
              {t('market.allAds')}
            </Link>
          </div>
          {categories.isError ? (
            <ErrorState error={categories.error} onRetry={() => categories.refetch()} />
          ) : (
            <MarketplaceCategories categories={categories.data} loading={categories.isPending} />
          )}
        </section>

        {home.isPending ? (
          <CardGridSkeleton count={4} />
        ) : home.isError ? (
          <ErrorState error={home.error} onRetry={() => home.refetch()} />
        ) : !d.recent.length ? (
          <EmptyState
            icon={ShoppingBag}
            title={t('market.emptyTitle')}
            body={t('market.emptyBody')}
            action={
              <Link to="/marketplace/create" className="font-semibold text-primary hover:underline">
                {t('market.postFirst')}
              </Link>
            }
          />
        ) : (
          <>
            {d.recommended?.length > 0 && (
              <Section id="mk-rec" title={t('market.home.recommended')} note={t(d.recommendedFrom === 'viewed' ? 'market.home.recommendedViewed' : 'market.home.recommendedPopular')}>
                <ListingGrid items={d.recommended.slice(0, 4)} categories={categories.data} label={t('market.home.recommended')} />
              </Section>
            )}
            <Section id="mk-fresh" title={t('market.home.fresh')} note={t('market.home.freshNote')} to="/marketplace/browse">
              <ListingGrid items={d.recent} categories={categories.data} label={t('market.home.fresh')} />
            </Section>
            {d.nearby?.length > 0 && (
              <Section
                id="mk-near"
                title={d.area ? t('market.nearbyTitle', { area: d.area }) : t('market.home.nearVignan')}
                note={d.area ? undefined : t('market.home.nearVignanNote')}
                to={d.area ? `/marketplace/browse?area=${encodeURIComponent(d.area)}` : undefined}
              >
                <ListingRail items={d.nearby} categories={categories.data} label={d.area ? t('market.nearbyTitle', { area: d.area }) : t('market.home.nearVignan')} />
              </Section>
            )}
          </>
        )}

        {viewed.length > 0 && (
          <Section id="mk-viewed" title={t('market.home.viewed')} note={t('market.home.viewedNote')} to="/marketplace/my-listings?tab=viewed">
            <ListingRail items={viewed.slice(0, 10)} categories={categories.data} label={t('market.home.viewed')} />
          </Section>
        )}
      </div>
      <PostAdButton />
    </>
  );
}
