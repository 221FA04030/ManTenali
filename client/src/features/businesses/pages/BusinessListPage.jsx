import { useMemo } from 'react';
import { FOOD_MAIN_SLUG } from '../../food/food.js';
import { Navigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { BedDouble, GraduationCap, HeartPulse, Store, Wrench } from 'lucide-react';
import { ListHeader, ListSearch } from '../../../components/ui/Header.jsx';
import { CATEGORY_PHOTO } from '../../../lib/photos.js';
import { EmptyAction, FeatureCta } from '../../../components/ui/FeatureCta.jsx';
import { LocationBar } from '../../../components/ui/LocationBar.jsx';
import { ListSkeleton } from '../../../components/ui/Skeleton.jsx';
import { EmptyState } from '../../../components/ui/EmptyState.jsx';
import { ErrorState } from '../../../components/ui/ErrorState.jsx';
import { Button } from '../../../components/ui/Button.jsx';
import { useLocationContext } from '../../../app/providers/LocationProvider.jsx';
import { BusinessFilters } from '../components/BusinessFilters.jsx';
import { BusinessRow } from '../components/BusinessTiles.jsx';
import { useBusinessList, KINDS } from '../api.js';
import { useCategoryTree, categoryName } from '../../categories/api.js';
import { allowedFilters, featureConfig, SERVICES, serviceGroups } from '../featureConfig.js';
import { ServicesPage } from './ServicesPage.jsx';

const FILTER_KEYS = ['kind', 'categoryId', 'subcategoryId', 'isVerified', 'openNow', 'sort', 'q'];

/** Each directory feature's own words (header, search, empty state, contribute link) and icon. */
const FEATURE_COPY = {
  'hotels-stay': { key: 'hotels', icon: BedDouble },
  education: { key: 'education', icon: GraduationCap },
  'health-medical': { key: 'health', icon: HeartPulse },
};

/**
 * Business directory: list with filters, near me / area, load more (FR-BUS-1/2).
 * Used by Health & Medical, Education, Hotels, Services and the full directory.
 */
export function BusinessDirectory() {
  const { t, i18n } = useTranslation();
  const { tree, isSuccess: categoriesReady, isError: categoriesFailed } = useCategoryTree('business');
  const [searchParams, setSearchParams] = useSearchParams();
  const { area, coords } = useLocationContext();

  // Services: providers and repair professionals only, browsed by group and type.
  const servicesMode = searchParams.get('kind') === 'service';
  const groups = useMemo(() => (servicesMode ? serviceGroups(tree) : []), [servicesMode, tree]);

  const filters = useMemo(() => {
    const f = {};
    for (const k of FILTER_KEYS) {
      const v = searchParams.get(k);
      if (v) f[k] = v;
    }
    if (f.kind && !KINDS.includes(f.kind)) delete f.kind;
    if (f.sort === 'distance' && !coords) delete f.sort;
    if (servicesMode) {
      if (!tree.length) return f;
      const group = groups.find((g) => g.main.id === f.categoryId);
      if (!group) delete f.categoryId;
      if (!group || !group.subs.some((c) => c.id === f.subcategoryId)) delete f.subcategoryId;
      return { ...allowedFilters(f, SERVICES.config, Boolean(coords)), kind: 'service' };
    }
    // The chosen feature decides which subcategories, filters and sorts apply.
    const main = tree.find((m) => m.id === f.categoryId);
    if (main && f.subcategoryId && !main.children.some((c) => c.id === f.subcategoryId)) delete f.subcategoryId;
    return main ? allowedFilters(f, featureConfig(main), Boolean(coords)) : f;
  }, [searchParams, coords, tree, servicesMode, groups]);

  const params = useMemo(() => {
    const p = { ...filters };
    // "All services": every Services group at once, never other kinds of business.
    if (servicesMode && !p.categoryId && groups.length) p.categoryIds = groups.map((g) => g.main.id).join(',');
    if (coords) {
      p.lat = coords.lat;
      p.lng = coords.lng;
      p.radiusKm = 10;
      p.sort ??= 'distance';
    } else if (area) {
      p.area = area;
    }
    return p;
  }, [filters, coords, area, servicesMode, groups]);

  // Services waits for the categories, so it never briefly lists other kinds of service.
  const query = useBusinessList(params, { enabled: !servicesMode || categoriesReady || categoriesFailed });
  const items = query.data?.pages.flatMap((p) => p.data) ?? [];
  const total = query.data?.pages[0]?.meta?.total ?? 0;

  const update = (patch) => {
    const next = new URLSearchParams(searchParams);
    for (const [k, v] of Object.entries(patch)) {
      if (v === undefined || v === '') next.delete(k);
      else next.set(k, v);
    }
    setSearchParams(next, { replace: true });
  };

  // Name the page after what was chosen (e.g. "Health & Medical" from the Home tile).
  const main = servicesMode ? undefined : tree.find((m) => m.id === filters.categoryId);
  const feature = servicesMode ? SERVICES.config : featureConfig(main);
  const mainName = main ? categoryName(main, i18n.language) : '';
  const title = main ? mainName : servicesMode ? t('business.servicesTitle') : t('pages.businesses');
  const copy = servicesMode ? { key: 'services', icon: Wrench } : main ? FEATURE_COPY[main.slug] : { key: 'directory', icon: Store };
  const text = (k) => (copy ? t(`feature.${copy.key}.${k}`) : k === 'subtitle' || k === 'search' ? t(`feature.category.${k}`, { name: mainName }) : t(`feature.directory.${k}`));
  const loading = query.isPending;
  // Filters the person chose (not the feature itself), for "Clear filters" on an empty list.
  const chosen = ['subcategoryId', 'openNow', 'isVerified', 'q'].filter((k) => filters[k]);

  // Food places have their own screen (Food & Drinks).
  if (main?.slug === FOOD_MAIN_SLUG) return <Navigate to="/food" replace />;

  return (
    <>
      {/* Compact top on every listing: back, title and a short line, search, then Near me / All areas. */}
      <ListHeader title={title} subtitle={text('subtitle')} searchTo={null} photo={servicesMode ? 'svc-mechanic' : main ? CATEGORY_PHOTO[main.slug] : undefined}>
        <ListSearch value={filters.q ?? ''} placeholder={text('search')} onSearch={(q) => update({ q })} />
        <LocationBar />
      </ListHeader>
      <div className="page-wide flex flex-col gap-3 px-4 pb-4 pt-2">
        <BusinessFilters
          feature={feature}
          mainCategory={main}
          serviceGroups={servicesMode ? groups : undefined}
          value={filters}
          onChange={update}
          nearMe={Boolean(coords)}
          total={query.isError ? undefined : total}
          loading={loading}
        />

        {loading ? (
          <ListSkeleton rows={4} />
        ) : query.isError ? (
          <ErrorState error={query.error} onRetry={() => query.refetch()} />
        ) : items.length === 0 ? (
          <EmptyState
            icon={copy?.icon ?? Store}
            title={text('emptyTitle')}
            body={chosen.length > 0 ? t('feature.common.tryOtherFilters') : area || coords ? t('feature.common.tryOtherArea') : null}
            action={
              chosen.length > 0 ? (
                <Button variant="secondary" size="sm" onClick={() => update(Object.fromEntries(chosen.map((k) => [k, undefined])))}>
                  {t('business.clearFilters')}
                </Button>
              ) : (
                <EmptyAction to="/manage/new">{text('cta')}</EmptyAction>
              )
            }
          />
        ) : (
          <>
            <ul className="flex flex-col gap-3 md:grid md:grid-cols-2 md:gap-4">
              {items.map((b) => (
                <li key={b.id} className="min-w-0 rounded-card bg-white shadow-card ring-1 ring-line px-3 transition-colors hover:ring-primary/40">
                  <BusinessRow business={b} />
                </li>
              ))}
            </ul>
            {query.hasNextPage && (
              <Button variant="secondary" onClick={() => query.fetchNextPage()} loading={query.isFetchingNextPage} loadingText={t('loading.loadingMore')} fullWidth>
                {t('common.loadMore')}
              </Button>
            )}
          </>
        )}

        {!loading && !query.isError && items.length > 0 && <FeatureCta to="/manage/new" title={text('cta')} body={text('ctaBody')} className="mt-1" />}
      </div>
    </>
  );
}

/** /businesses (Services, ?kind=service, has its own screen). */
export default function BusinessListPage() {
  const [searchParams] = useSearchParams();
  return searchParams.get('kind') === 'service' ? <ServicesPage /> : <BusinessDirectory />;
}
