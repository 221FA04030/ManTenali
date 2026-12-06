import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Plus, ShoppingBag } from 'lucide-react';
import { useLocationContext } from '../../../app/providers/LocationProvider.jsx';
import { EmptyState } from '../../../components/ui/EmptyState.jsx';
import { ErrorState } from '../../../components/ui/ErrorState.jsx';
import { CardGridSkeleton } from '../../../components/ui/Skeleton.jsx';
import { ChipRow, chip } from '../../../components/ui/Chips.jsx';
import { MarketplaceHeader } from '../components/MarketplaceHeader.jsx';
import { MarketplaceSearch } from '../components/MarketplaceSearch.jsx';
import { MarketplaceCategories } from '../components/MarketplaceCategories.jsx';
import { ListingGrid, ListingRail } from '../components/ListingCard.jsx';
import { useMarketCategories, useMarketHome } from '../api.js';

function Section({ id, title, to, children }) {
  const { t } = useTranslation();
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <div className="flex items-end justify-between gap-3">
        <h2 id={id} className="font-display text-[20px] font-bold leading-tight tracking-[-0.02em] text-heading">
          {title}
        </h2>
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

/** /marketplace - Tenali's local marketplace: search, categories, featured, recent and nearby ads. */
export default function MarketplaceHomePage() {
  const { t } = useTranslation();
  const { area } = useLocationContext();
  const categories = useMarketCategories();
  const home = useMarketHome(area);
  const d = home.data;

  return (
    <>
      <MarketplaceHeader title={t('market.title')} area={area} subtitle={t('feature.marketplace.subtitle')} photo="mk-others">
        <MarketplaceSearch />
      </MarketplaceHeader>
      <div className="page-wide flex flex-col gap-2 p-4 pb-28">
        <ChipRow label={t('market.filters.type')}>
          <Link to="/marketplace/browse" className={chip(true)}>
            {t('market.types.all')}
          </Link>
          <Link to="/marketplace/browse?listingType=sale" className={chip(false)}>
            {t('market.types.sale')}
          </Link>
          <Link to="/marketplace/browse?listingType=rent" className={chip(false)}>
            {t('market.types.rent')}
          </Link>
          <Link to="/marketplace/category/services" className={chip(false)}>
            {t('market.types.service')}
          </Link>
        </ChipRow>

        <Section id="mk-cats" title={t('market.categoriesTitle')} band={false} className="pt-2">
          {categories.isError ? (
            <ErrorState error={categories.error} onRetry={() => categories.refetch()} />
          ) : (
            <MarketplaceCategories categories={categories.data} loading={categories.isPending} />
          )}
        </Section>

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
            {d.featured.length > 0 && (
              <Section id="mk-featured" title={t('market.featuredTitle')} to="/marketplace/browse?featured=true">
                <ListingRail items={d.featured} categories={categories.data} label={t('market.featuredTitle')} />
              </Section>
            )}
            <Section id="mk-recent" title={t('market.recentTitle')} to="/marketplace/browse">
              <ListingGrid items={d.recent} categories={categories.data} />
            </Section>
            {d.nearby.length > 0 && (
              <Section id="mk-nearby" title={t('market.nearbyTitle', { area: d.area })} to={`/marketplace/browse?area=${encodeURIComponent(d.area)}`}>
                <ListingRail items={d.nearby} categories={categories.data} label={t('market.nearbyTitle', { area: d.area })} />
              </Section>
            )}
          </>
        )}
      </div>
      <PostAdButton />
    </>
  );
}
