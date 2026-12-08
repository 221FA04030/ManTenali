import { useMemo, useState } from 'react';
import { Navigate, useParams, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ClipboardList, Heart, SearchX } from 'lucide-react';
import { useLocationContext } from '../../../app/providers/LocationProvider.jsx';
import { Button } from '../../../components/ui/Button.jsx';
import { ChipBar, CircleRow, CircleTile, FeatureListHeader, FeaturePage, HeaderLink, pillChip } from '../../../components/ui/FeatureList.jsx';
import { EmptyState } from '../../../components/ui/EmptyState.jsx';
import { ErrorState } from '../../../components/ui/ErrorState.jsx';
import { MARKET_PHOTO } from '../../../lib/photos.js';
import { MarketplaceSearch } from '../components/MarketplaceSearch.jsx';
import { MarketplaceFilters, FILTER_KEYS, QuickFilters } from '../components/MarketplaceFilters.jsx';
import { ListingList, ListingListSkeleton } from '../components/ListingCard.jsx';
import { PostAdButton } from './MarketplaceHomePage.jsx';
import { useMarketCategories, useMarketListings } from '../api.js';
import { findCategory, nameOf, offeredCategories, offeredSubcategories } from '../marketUtils.js';

const KEYS = [...FILTER_KEYS, 'featured'];

/**
 * /marketplace/category/:category and /marketplace/browse - ads with search,
 * subcategory chips and filters. Filters live in the address (shareable, Back works)
 * and are applied by the server, one page at a time.
 */
/** Hostels and rents have their own screens: their old marketplace category links open those. */
const OWN_SCREEN = { hostels: '/hostels', rooms: '/rents' };

export default function MarketplaceCategoryPage() {
  const { category } = useParams();
  return OWN_SCREEN[category] ? <Navigate to={OWN_SCREEN[category]} replace /> : <CategoryBrowse />;
}

function CategoryBrowse() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const { category } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const { area, setArea } = useLocationContext();
  const categories = useMarketCategories();
  const cat = findCategory(categories.data, category);

  const filters = useMemo(() => {
    const f = {};
    for (const k of KEYS) {
      const v = searchParams.get(k);
      if (v) f[k] = v;
    }
    return f;
  }, [searchParams]);
  // The place the person chose (Home or any list) applies here too; an ?area= in the
  // address (a shared link, "Nearby" View all) wins. Ads have no map point, so with
  // Near me on, the chosen area (if any) is used.
  const effectiveArea = filters.area ?? (area || undefined);
  const params = useMemo(
    () => ({ ...filters, ...(category ? { category } : {}), ...(effectiveArea ? { area: effectiveArea } : {}) }),
    [filters, category, effectiveArea],
  );
  const query = useMarketListings(params);
  const items = query.data?.pages.flatMap((p) => p.data) ?? [];
  const total = query.data?.pages[0]?.meta?.total ?? 0;

  const update = (patch, replaceAll = false) => {
    // The area is the app-wide chosen place: changing it here changes it everywhere.
    if (replaceAll || 'area' in patch) {
      const nextArea = patch.area ?? '';
      if (nextArea !== area) setArea(nextArea);
      patch = { ...patch, area: undefined };
    }
    const next = replaceAll ? new URLSearchParams() : new URLSearchParams(searchParams);
    for (const [k, v] of Object.entries(patch)) {
      if (v === undefined || v === '' || v === null) next.delete(k);
      else next.set(k, String(v));
    }
    setSearchParams(next, { replace: true });
  };

  const title = cat ? nameOf(cat, lang) : filters.q ? t('market.resultsFor', { q: filters.q }) : t('market.allAds');
  const [searchOpen, setSearchOpen] = useState(Boolean(filters.q));
  const chip = pillChip;

  return (
    <FeaturePage>
      <FeatureListHeader
        title={title}
        place={effectiveArea ? t('market.areaTenali', { area: effectiveArea }) : null}
        backTo="/marketplace"
        actions={
          <>
            <HeaderLink to="/marketplace/favourites" label={t('market.top.wishlist')} icon={Heart} />
            <HeaderLink to="/marketplace/my-listings" label={t('market.myAds')} icon={ClipboardList} />
          </>
        }
        search={{ open: searchOpen, onToggle: () => setSearchOpen((o) => !o), openLabel: t('common.search'), closeLabel: t('svc.closeSearch') }}
      >
        {searchOpen && <MarketplaceSearch key={filters.q ?? ''} defaultValue={filters.q ?? ''} onSearch={(q) => update({ q })} />}
      </FeatureListHeader>
      <div className="page-wide flex flex-col gap-3 pb-28 pt-1">
        {/* The categories as round photos: All ads, then each category (the open one ringed). */}
        <CircleRow label={t('market.categoriesTitle')}>
          <CircleTile label={t('market.allAds')} to="/marketplace/browse" active={!cat} />
          {offeredCategories(categories.data).map((c) => (
            <CircleTile key={c.key} label={nameOf(c, lang)} photo={MARKET_PHOTO[c.key]} to={`/marketplace/category/${c.key}`} active={cat?.key === c.key} />
          ))}
        </CircleRow>

        {/* All ads: sale / rent; a category: its subcategories. */}
        {!cat && (
          <ChipBar label={t('market.filters.type')}>
            {[
              [undefined, 'all'],
              ['sale', 'sale'],
              ['rent', 'rent'],
            ].map(([value, key]) => (
              <button key={key} type="button" aria-pressed={filters.listingType === value} className={chip(filters.listingType === value)} onClick={() => update({ listingType: value })}>
                {t(`market.types.${key}`)}
              </button>
            ))}
          </ChipBar>
        )}
        {cat && (
          <ChipBar label={t('market.subcategories')}>
            <button type="button" aria-pressed={!filters.subcategory} className={chip(!filters.subcategory)} onClick={() => update({ subcategory: undefined })}>
              {t('market.types.all')}
            </button>
            {offeredSubcategories(cat).map((s) => (
              <button key={s.key} type="button" aria-pressed={filters.subcategory === s.key} className={chip(filters.subcategory === s.key)} onClick={() => update({ subcategory: s.key })}>
                {nameOf(s, lang)}
              </button>
            ))}
          </ChipBar>
        )}
        <ChipBar label={t('market.quick.label')}>
          <MarketplaceFilters value={{ ...filters, area: effectiveArea }} onApply={(f) => update(f, true)} category={category} categories={categories.data} chipClass={chip} />
          <QuickFilters value={filters} onChange={update} showCondition={!cat || cat.condition} chipClass={chip} />
        </ChipBar>

        <div className="flex flex-col gap-3 px-4">
        {query.isPending ? (
          <ListingListSkeleton />
        ) : query.isError ? (
          <ErrorState error={query.error} onRetry={() => query.refetch()} />
        ) : items.length === 0 ? (
          <EmptyState icon={SearchX} title={t('market.noResultsTitle')} body={t('market.noResultsBody')} />
        ) : (
          <>
            <p className="text-[12.5px] text-meta" aria-live="polite">
              {t('market.count', { count: total })}
            </p>
            <ListingList items={items} categories={categories.data} label={title} />
            {query.hasNextPage && (
              <Button variant="secondary" onClick={() => query.fetchNextPage()} loading={query.isFetchingNextPage} loadingText={t('loading.loadingMore')} fullWidth>
                {t('common.loadMore')}
              </Button>
            )}
          </>
        )}
        </div>
      </div>
      <PostAdButton />
    </FeaturePage>
  );
}
