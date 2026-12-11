import { useEffect, useMemo, useRef } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Plus, SearchX, ShoppingBag } from 'lucide-react';
import { EmptyState } from '../../../components/ui/EmptyState.jsx';
import { ErrorState } from '../../../components/ui/ErrorState.jsx';
import { Button } from '../../../components/ui/Button.jsx';
import { Skeleton } from '../../../components/ui/Skeleton.jsx';
import { ChipBar, CircleRow, CircleTile, pillChip } from '../../../components/ui/FeatureList.jsx';
import { MARKET_PHOTO } from '../../../lib/photos.js';
import { cn } from '../../../lib/cn.js';
import { MarketplaceTopBar } from '../components/MarketplaceTopBar.jsx';
import { MarketplaceFilters, FILTER_KEYS } from '../components/MarketplaceFilters.jsx';
import { ListingGrid } from '../components/ListingCard.jsx';
import { useMarketCategories, useMarketHome, useMarketListings } from '../api.js';
import { findCategory, nameOf, offeredCategories, offeredSubcategories, OWN_SCREEN } from '../marketUtils.js';
import { useMarketMemory, viewedCategories } from '../marketMemory.js';

/** Everything the screen shows is in the address (shareable; Back leaves OLX in one step). */
const KEYS = ['category', ...FILTER_KEYS, 'featured'];
/** Filters that belong to one category: dropped when another category is chosen. */
const CATEGORY_SPECIFIC = ['subcategory', 'listingType', 'bedrooms', 'furnishing', 'brand', 'fuel', 'minYear', 'breed'];
const SORTS = ['newest', 'price_asc', 'price_desc'];

/** Floating "Post Ad" button, above the bottom navigation on phones. */
export function PostAdButton() {
  const { t } = useTranslation();
  return (
    <Link
      to="/marketplace/create"
      className="fixed bottom-[calc(5.75rem+env(safe-area-inset-bottom))] right-4 z-40 inline-flex min-h-[52px] items-center gap-2 rounded-full bg-primary-dark px-5 text-[15px] font-bold text-white shadow-post transition-colors hover:bg-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 lg:bottom-8 lg:right-8"
    >
      <Plus className="h-5 w-5" aria-hidden="true" />
      {t('market.postAd')}
    </Link>
  );
}

/** Two columns of card placeholders, the same shape as the cards. */
function GridSkeleton() {
  return (
    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3 lg:grid-cols-4" aria-busy="true" aria-hidden="true">
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="overflow-hidden rounded-[18px] bg-white ring-1 ring-black/[0.04]">
          <Skeleton className="aspect-[8/5] w-full rounded-none" />
          <div className="flex flex-col gap-2 p-3">
            <Skeleton className="h-5 w-1/2" />
            <Skeleton className="h-4 w-4/5" />
            <Skeleton className="h-5 w-3/5" />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Loads the next page when the end of the grid comes near (the Load more button stays as a fallback). */
function useLoadMoreOnScroll(query) {
  const ref = useRef(null);
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = query;
  useEffect(() => {
    const el = ref.current;
    if (!el || !hasNextPage || isFetchingNextPage || typeof IntersectionObserver === 'undefined') return undefined;
    const io = new IntersectionObserver(([entry]) => entry.isIntersecting && fetchNextPage(), { rootMargin: '600px 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);
  return ref;
}

/**
 * /marketplace - OLX, the one screen of the student marketplace: search, the categories as round
 * photos (All first), Filters and the sort pills, then the ads in two columns, with Post Ad floating
 * above the bottom navigation. Category, search, filters and sort live in the address and change in
 * place (replace), so the screen is never stacked twice and Back returns to the previous ManaVignan
 * screen. Ads come from GET /marketplace/listings (server-side filters, a page at a time, loaded as
 * you scroll). On the plain view (All, no search, filters or sort) "Recommended for you" comes first
 * when GET /marketplace/home has recommendations, then every other ad; an ad is never shown twice.
 * The old /marketplace/browse and /marketplace/category/:key addresses open this screen.
 */
export default function MarketplaceHomePage() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const [searchParams, setSearchParams] = useSearchParams();
  const categories = useMarketCategories();

  const f = useMemo(() => {
    const out = {};
    for (const k of KEYS) {
      const v = searchParams.get(k);
      if (v) out[k] = v;
    }
    return out;
  }, [searchParams]);
  const cat = findCategory(categories.data, f.category);
  // Once the categories are known, an unknown category key shows All instead of an error.
  const categoryKey = categories.data && !cat ? undefined : f.category;
  const { category: _category, ...filters } = f;
  const params = useMemo(() => ({ ...filters, ...(categoryKey ? { category: categoryKey } : {}) }), [f, categoryKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const plain = Object.keys(params).length === 0;
  const viewed = useMarketMemory('viewed');
  const wanted = useMemo(() => viewedCategories(viewed).sort().join(','), [viewed]);
  const home = useMarketHome(undefined, wanted, { enabled: plain });
  const query = useMarketListings(params);
  const sentinel = useLoadMoreOnScroll(query);

  const recommended = plain ? (home.data?.recommended ?? []) : [];
  const listed = query.data?.pages.flatMap((p) => p.data) ?? [];
  const total = query.data?.pages[0]?.meta?.total ?? 0;
  // Recommended ads first, then the rest: an ad is shown once (pages and recommendations can overlap).
  const seen = new Set();
  const items = [...recommended, ...listed].filter((l) => !seen.has(l.id) && seen.add(l.id));

  const update = (patch, { reset = false } = {}) => {
    const next = reset ? new URLSearchParams() : new URLSearchParams(searchParams);
    for (const [k, v] of Object.entries(patch)) {
      if (v === undefined || v === '' || v === null) next.delete(k);
      else next.set(k, String(v));
    }
    setSearchParams(next, { replace: true });
  };
  const chooseCategory = (key) => update({ category: key, ...Object.fromEntries(CATEGORY_SPECIFIC.map((k) => [k, undefined])) });

  if (OWN_SCREEN[f.category]) return <Navigate to={OWN_SCREEN[f.category]} replace />;

  const sort = filters.sort ?? 'newest';
  const showRecommended = recommended.length > 0;
  const title = showRecommended ? t('market.home.recommended') : filters.q ? t('market.resultsFor', { q: filters.q }) : cat ? nameOf(cat, lang) : t('market.allAds');
  const note = showRecommended
    ? t(home.data.recommendedFrom === 'viewed' ? 'market.home.recommendedViewed' : 'market.home.recommendedPopular')
    : query.data
      ? t('market.count', { count: total })
      : null;
  const loading = query.isPending || (plain && home.isPending && home.fetchStatus !== 'idle');
  const subcategories = cat ? offeredSubcategories(cat) : [];

  return (
    <>
      <MarketplaceTopBar search={{ value: filters.q ?? '', onSearch: (q) => update({ q }), resetKey: `${filters.q ?? ''}|${f.category ?? ''}` }} />
      <div className="page-wide flex flex-col gap-3 pb-28 pt-3">
        {/* The categories, All first; the chosen one is ringed. */}
        <CircleRow label={t('market.categoriesTitle')}>
          <CircleTile label={t('market.types.all')} active={!categoryKey} onClick={() => chooseCategory(undefined)} />
          {offeredCategories(categories.data).map((c) => (
            <CircleTile key={c.key} label={nameOf(c, lang)} photo={MARKET_PHOTO[c.key]} active={categoryKey === c.key} onClick={() => chooseCategory(c.key)} />
          ))}
        </CircleRow>

        {subcategories.length > 0 && (
          <ChipBar label={t('market.subcategories')}>
            <button type="button" aria-pressed={!filters.subcategory} className={pillChip(!filters.subcategory)} onClick={() => update({ subcategory: undefined })}>
              {t('market.types.all')}
            </button>
            {subcategories.map((s) => (
              <button key={s.key} type="button" aria-pressed={filters.subcategory === s.key} className={pillChip(filters.subcategory === s.key)} onClick={() => update({ subcategory: s.key })}>
                {nameOf(s, lang)}
              </button>
            ))}
          </ChipBar>
        )}

        {/* Filters (price, condition, negotiable, type and the category's own details), then the sort. */}
        <ChipBar label={t('market.quick.label')}>
          <MarketplaceFilters
            value={filters}
            onApply={(d) => update({ ...d, category: f.category }, { reset: true })}
            category={categoryKey}
            categories={categories.data}
            chipClass={(on) =>
              cn(
                'inline-flex min-h-[40px] shrink-0 select-none items-center gap-1.5 whitespace-nowrap rounded-full bg-primary-light px-4 text-[14px] font-semibold text-primary-dark shadow-[0_2px_8px_rgba(22,101,52,0.12)] ring-inset transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
                on ? 'ring-[1.5px] ring-primary' : 'ring-1 ring-primary/25 hover:ring-primary/50',
              )
            }
          />
          <span aria-hidden="true" className="mx-0.5 h-7 w-px shrink-0 bg-line" />
          {SORTS.map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={sort === k}
              className={cn(pillChip(sort === k), 'min-h-[40px]', sort === k && 'bg-white text-primary-dark')}
              onClick={() => update({ sort: k === 'newest' ? undefined : k })}
            >
              {t(`market.quick.${k}`)}
            </button>
          ))}
        </ChipBar>

        <section aria-labelledby="mk-ads" className="flex flex-col gap-2.5 px-4 pt-1">
          <div>
            <h2 id="mk-ads" className="font-display text-[20px] font-bold leading-tight tracking-[-0.02em] text-heading">
              {title}
            </h2>
            {note && (
              <p className="mt-0.5 text-[13px] text-meta" aria-live="polite">
                {note}
              </p>
            )}
          </div>
          {loading ? (
            <GridSkeleton />
          ) : query.isError && !items.length ? (
            <ErrorState error={query.error} onRetry={() => query.refetch()} />
          ) : items.length === 0 ? (
            plain ? (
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
              <EmptyState icon={SearchX} title={t('market.noResultsTitle')} body={t('market.noResultsBody')} />
            )
          ) : (
            <>
              <ListingGrid items={items} categories={categories.data} label={title} variant="olx" />
              <div ref={sentinel} aria-hidden="true" />
              {query.hasNextPage && (
                <Button variant="secondary" onClick={() => query.fetchNextPage()} loading={query.isFetchingNextPage} loadingText={t('loading.loadingMore')} fullWidth>
                  {t('common.loadMore')}
                </Button>
              )}
            </>
          )}
        </section>
      </div>
      <PostAdButton />
    </>
  );
}
