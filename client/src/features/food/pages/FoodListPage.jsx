import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { BadgeCheck, ChevronLeft, Clock, Leaf, Search, UtensilsCrossed, X } from 'lucide-react';
import { useLocationContext } from '../../../app/providers/LocationProvider.jsx';
import { ListSearch } from '../../../components/ui/Header.jsx';
import { LocationBar } from '../../../components/ui/LocationBar.jsx';
import { Photo } from '../../../components/ui/Photo.jsx';
import { EmptyState } from '../../../components/ui/EmptyState.jsx';
import { ErrorState } from '../../../components/ui/ErrorState.jsx';
import { Button } from '../../../components/ui/Button.jsx';
import { usePageTitle } from '../../../lib/usePageTitle.js';
import { cn } from '../../../lib/cn.js';
import { useBusinessList } from '../../businesses/api.js';
import { FoodCard, FoodCardSkeleton } from '../components/FoodCard.jsx';
import { FOOD_TYPES, PRICE_RANGES, findFoodCategory } from '../food.js';

const focusRing = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2';
const iconBtn = cn('flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-heading transition-colors hover:bg-primary-light', focusRing);
const pill = (on) =>
  cn(
    'inline-flex min-h-[36px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-[13px] font-semibold transition-colors',
    on ? 'bg-primary text-white' : 'bg-white text-heading ring-1 ring-inset ring-line hover:ring-primary/50',
    focusRing,
  );

const SORTS = ['newest', 'rating', 'popular'];
const TOGGLES = [
  { key: 'veg', icon: Leaf, label: 'food.filters.veg' },
  { key: 'openNow', icon: Clock, label: 'food.filters.openNow' },
  { key: 'isVerified', icon: BadgeCheck, label: 'food.filters.verified' },
];

/** Loads the next page when the end of the list scrolls into view (the button stays as a fallback). */
function useLoadMoreOnView(query) {
  const ref = useRef(null);
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = query;
  useEffect(() => {
    const el = ref.current;
    if (!el || !hasNextPage || typeof IntersectionObserver === 'undefined') return undefined;
    const io = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && !isFetchingNextPage && fetchNextPage(), { rootMargin: '400px 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);
  return ref;
}

/**
 * /food/:type (or /food/all): the places in Tenali that serve one food type, or one of Home's food
 * categories (which may combine types, e.g. Ice Creams & Desserts): search, the other
 * types to switch to, filters (veg, open now, verified, price) and sort; then the listings, with
 * more loading as you scroll. Only real, published listings are shown.
 */
export default function FoodListPage() {
  const { type: typeKey } = useParams();
  const type = findFoodCategory(typeKey);
  if (!type && typeKey !== 'all') return <Navigate to="/food" replace />;
  return <FoodList key={typeKey} type={type} />;
}

function FoodList({ type }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { area } = useLocationContext();
  const q = searchParams.get('q') ?? '';
  const [searchOpen, setSearchOpen] = useState(Boolean(q));
  const title = type ? t(type.labelKey) : t('food.allTitle');
  const isType = (key) => type?.types.length === 1 && type.types[0] === key;
  usePageTitle(title);

  const flag = (k) => searchParams.get(k) === 'true';
  const priceRange = PRICE_RANGES.includes(Number(searchParams.get('price'))) ? Number(searchParams.get('price')) : null;
  const sort = SORTS.includes(searchParams.get('sort')) ? searchParams.get('sort') : 'newest';
  const update = (patch) => {
    const next = new URLSearchParams(searchParams);
    for (const [k, v] of Object.entries(patch)) {
      if (!v) next.delete(k);
      else next.set(k, String(v));
    }
    setSearchParams(next, { replace: true });
  };

  const params = useMemo(() => {
    const p = { kind: 'food' };
    if (type) p.foodType = type.types.join(',');
    if (q) p.q = q;
    if (area) p.area = area;
    for (const { key } of TOGGLES) if (searchParams.get(key) === 'true') p[key] = true;
    if (priceRange) p.priceRange = priceRange;
    if (sort !== 'newest') p.sort = sort;
    return p;
  }, [type, q, area, searchParams, priceRange, sort]);
  const query = useBusinessList(params);
  const items = query.data?.pages.flatMap((p) => p.data) ?? [];
  const total = query.data?.pages[0]?.meta?.total ?? 0;
  const sentinel = useLoadMoreOnView(query);
  const filtered = Boolean(q || priceRange || TOGGLES.some(({ key }) => flag(key)));
  const addTo = '/manage/new?category=food';

  return (
    <>
      <header className="sticky top-0 z-30 border-b border-line bg-white/95 pt-[max(env(safe-area-inset-top),6px)] backdrop-blur supports-[backdrop-filter]:bg-white/90">
        <div className="page-wide flex min-h-[56px] items-center gap-1 px-2 sm:px-4">
          <button type="button" onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/food'))} aria-label={t('nav.back')} className={iconBtn}>
            <ChevronLeft className="h-6 w-6" aria-hidden="true" />
          </button>
          <h1 className="min-w-0 flex-1 truncate text-center font-display text-[19px] font-bold tracking-[-0.01em] text-heading">{title}</h1>
          <button type="button" onClick={() => setSearchOpen((o) => !o)} aria-expanded={searchOpen} aria-label={t(searchOpen ? 'food.closeSearch' : 'food.openSearch')} className={iconBtn}>
            {searchOpen ? <X className="h-[22px] w-[22px]" aria-hidden="true" /> : <Search className="h-[22px] w-[22px]" aria-hidden="true" />}
          </button>
        </div>
        {searchOpen && (
          <div className="page-wide px-4 pb-3">
            <ListSearch value={q} placeholder={t('food.searchPlaceholder')} onSearch={(v) => update({ q: v })} />
          </div>
        )}
      </header>

      <div className="page-wide flex flex-col gap-3 pb-8 pt-3">
        {/* The other food types: switch without going back. */}
        <nav aria-label={t('food.typesLabel')}>
          <ul className="no-scrollbar flex snap-x gap-2 overflow-x-auto px-4 pb-1">
            <li className="shrink-0 snap-start">
              <Link to={`/food/all${q ? `?q=${encodeURIComponent(q)}` : ''}`} aria-current={!type ? 'page' : undefined} className={pill(!type)}>
                {t('food.allShort')}
              </Link>
            </li>
            {FOOD_TYPES.map((x) => (
              <li key={x.key} className="shrink-0 snap-start">
                <Link to={`/food/${x.key}`} aria-current={isType(x.key) ? 'page' : undefined} className={cn(pill(isType(x.key)), 'pl-1')}>
                  <Photo name={x.photo} sizes="32px" className="h-7 w-7 shrink-0 rounded-full" />
                  {t(`food.types.${x.key}.name`)}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <div role="group" aria-label={t('food.filtersLabel')} className="no-scrollbar flex items-center gap-2 overflow-x-auto px-4">
          {TOGGLES.map(({ key, icon: Icon, label }) => (
            <button key={key} type="button" aria-pressed={flag(key)} onClick={() => update({ [key]: flag(key) ? '' : 'true' })} className={pill(flag(key))}>
              <Icon className="h-4 w-4" aria-hidden="true" />
              {t(label)}
            </button>
          ))}
          {PRICE_RANGES.map((n) => (
            <button key={n} type="button" aria-pressed={priceRange === n} aria-label={t(`food.price.${n}`)} title={t(`food.price.${n}`)} onClick={() => update({ price: priceRange === n ? '' : n })} className={pill(priceRange === n)}>
              {'₹'.repeat(n)}
            </button>
          ))}
          <span className="relative inline-flex shrink-0 items-center">
            <select
              aria-label={t('food.sortLabel')}
              value={sort}
              onChange={(e) => update({ sort: e.target.value === 'newest' ? '' : e.target.value })}
              className={cn('min-h-[36px] appearance-none rounded-full bg-white py-0 pl-3.5 pr-8 text-[13px] font-semibold text-heading ring-1 ring-inset ring-line', focusRing)}
            >
              {SORTS.map((s) => (
                <option key={s} value={s}>
                  {t(`food.sort.${s}`)}
                </option>
              ))}
            </select>
            <span className="pointer-events-none absolute right-3 text-[10px] text-meta" aria-hidden="true">
              ▼
            </span>
          </span>
        </div>

        <div className="flex flex-col gap-3 px-4">
          <LocationBar nearMe={false} />
          {!query.isPending && !query.isError && (
            <p className="text-[12.5px] text-meta" aria-live="polite">
              {t('food.count', { count: total })}
            </p>
          )}
          {query.isPending ? (
            <div className="grid gap-3 md:grid-cols-2" aria-busy="true">
              {Array.from({ length: 4 }, (_, i) => (
                <FoodCardSkeleton key={i} />
              ))}
            </div>
          ) : query.isError ? (
            <ErrorState error={query.error} onRetry={() => query.refetch()} />
          ) : items.length === 0 ? (
            <EmptyState
              icon={UtensilsCrossed}
              title={t('food.emptyTitle')}
              body={filtered ? t('feature.common.tryOtherFilters') : area ? t('feature.common.tryOtherArea') : t('food.emptyBody')}
              action={
                filtered ? (
                  <Button variant="secondary" size="sm" onClick={() => setSearchParams(new URLSearchParams(), { replace: true })}>
                    {t('business.clearFilters')}
                  </Button>
                ) : (
                  <Link to={addTo} className="font-semibold text-primary hover:underline">
                    {t('food.addListing')}
                  </Link>
                )
              }
            />
          ) : (
            <>
              <ul className="grid gap-3 md:grid-cols-2 md:gap-4" aria-label={title}>
                {items.map((b) => (
                  <li key={b.id} className="min-w-0">
                    <FoodCard business={b} type={type} />
                  </li>
                ))}
              </ul>
              <div ref={sentinel} />
              {query.hasNextPage && (
                <Button variant="secondary" onClick={() => query.fetchNextPage()} loading={query.isFetchingNextPage} loadingText={t('loading.loadingMore')} fullWidth>
                  {t('common.loadMore')}
                </Button>
              )}
              <p className="pt-2 text-center text-[13px] text-meta">
                {t('food.ownerShort')}{' '}
                <Link to={addTo} className="font-semibold text-primary hover:underline">
                  {t('food.addListing')}
                </Link>
              </p>
            </>
          )}
        </div>
      </div>
    </>
  );
}
