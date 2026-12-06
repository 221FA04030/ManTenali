import { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Heart, Plus, ShoppingBag } from 'lucide-react';
import { useLocationContext } from '../../../app/providers/LocationProvider.jsx';
import { ChipRow, chip } from '../../../components/ui/Chips.jsx';
import { EmptyState } from '../../../components/ui/EmptyState.jsx';
import { ErrorState } from '../../../components/ui/ErrorState.jsx';
import { ListSkeleton } from '../../../components/ui/Skeleton.jsx';
import { cldUrl } from '../../../lib/cloudinary.js';
import { useFavorites } from '../../favorites/api.js';
import { MarketplaceHeader } from '../components/MarketplaceHeader.jsx';
import { ListingGrid } from '../components/ListingCard.jsx';
import { ListingStatusBadge } from '../components/ListingStatusBadge.jsx';
import { SellerActions } from '../components/SellerActions.jsx';
import { useMarketCategories, useMyListings } from '../api.js';
import { iconFor, findCategory, priceLabel } from '../marketUtils.js';

/** Dashboard tabs: the ad statuses a seller sees, then saved ads. */
export const TABS = ['active', 'pending', 'rejected', 'sold', 'rented', 'draft', 'expired', 'suspended', 'favourites'];

function MyListingRow({ listing: l, categories }) {
  const { t, i18n } = useTranslation();
  const Icon = iconFor(findCategory(categories, l.category));
  return (
    <li className="flex flex-col gap-2">
      <Link to={`/marketplace/listing/${l.id}`} className="flex gap-3 rounded-2xl bg-white p-3 shadow-soft ring-1 ring-black/[0.05] hover:bg-primary-light/30">
        {l.image ? (
          <img src={cldUrl(l.image.url, { w: 160, h: 160 })} alt="" width={80} height={80} loading="lazy" decoding="async" className="h-20 w-20 shrink-0 rounded-xl object-cover" />
        ) : (
          <span className="flex h-20 w-20 shrink-0 items-center justify-center rounded-xl bg-primary-light text-primary/60">
            <Icon className="h-8 w-8" aria-hidden="true" />
          </span>
        )}
        <span className="flex min-w-0 flex-col gap-1">
          <span className="truncate text-[15px] font-bold text-heading">{l.title}</span>
          <span className="text-sm font-semibold text-heading">{priceLabel(l, t, i18n.language)}</span>
          <ListingStatusBadge status={l.status} className="w-fit" />
        </span>
      </Link>
      <SellerActions listing={l} compact />
    </li>
  );
}

/** /marketplace/my-listings and /marketplace/favourites - my ads by status, and ads I saved. */
export default function MyListingsPage({ initialTab }) {
  const { t } = useTranslation();
  const { area } = useLocationContext();
  const [params, setParams] = useSearchParams();
  const tab = TABS.includes(params.get('tab')) ? params.get('tab') : (initialTab ?? 'active');
  const categories = useMarketCategories();
  const mine = useMyListings();
  const favs = useFavorites();

  const groups = useMemo(() => {
    const g = Object.fromEntries(TABS.map((k) => [k, []]));
    for (const l of mine.data ?? []) (g[l.status] ?? g.draft).push(l);
    g.favourites = (favs.data ?? []).filter((f) => f.targetType === 'listing' && f.item).map((f) => f.item);
    return g;
  }, [mine.data, favs.data]);

  const loading = tab === 'favourites' ? favs.isPending : mine.isPending;
  const error = tab === 'favourites' ? favs.error : mine.error;
  const items = groups[tab];

  return (
    <>
      <MarketplaceHeader title={t('market.myAds')} area={area} />
      <div className="page-wide flex flex-col gap-4 p-4 pb-10">
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm text-meta">{t('market.myAdsIntro')}</p>
          <Link to="/marketplace/create" className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-full bg-primary px-4 text-sm font-bold text-white hover:bg-primary-dark">
            <Plus className="h-4 w-4" aria-hidden="true" />
            {t('market.postAd')}
          </Link>
        </div>
        <ChipRow label={t('market.myAds')}>
          {TABS.map((k) => (
            <button key={k} type="button" aria-pressed={tab === k} className={chip(tab === k)} onClick={() => setParams({ tab: k }, { replace: true })}>
              {t(`market.tabs.${k}`)}
              <span className="text-xs opacity-80">{groups[k].length}</span>
            </button>
          ))}
        </ChipRow>

        {loading ? (
          <ListSkeleton rows={3} />
        ) : error ? (
          <ErrorState error={error} onRetry={() => (tab === 'favourites' ? favs.refetch() : mine.refetch())} />
        ) : items.length === 0 ? (
          <EmptyState
            icon={tab === 'favourites' ? Heart : ShoppingBag}
            title={t(`market.emptyTabs.${tab}`)}
            body={tab === 'favourites' ? t('market.emptyFavouritesBody') : t('market.emptyMineBody')}
            action={
              <Link to={tab === 'favourites' ? '/marketplace' : '/marketplace/create'} className="inline-flex min-h-tap items-center font-semibold text-primary hover:underline">
                {t(tab === 'favourites' ? 'market.browseAds' : 'market.postAd')}
              </Link>
            }
          />
        ) : tab === 'favourites' ? (
          <ListingGrid items={items} categories={categories.data} />
        ) : (
          <ul className="grid gap-4 md:grid-cols-2">
            {items.map((l) => (
              <MyListingRow key={l.id} listing={l} categories={categories.data} />
            ))}
          </ul>
        )}
      </div>
    </>
  );
}
