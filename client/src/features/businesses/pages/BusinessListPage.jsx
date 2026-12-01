import { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Plus, Store } from 'lucide-react';
import { ListHeader } from '../../../components/ui/Header.jsx';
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

const FILTER_KEYS = ['kind', 'categoryId', 'subcategoryId', 'isVerified', 'openNow', 'sort', 'cuisine', 'priceRange', 'isVegFriendly'];

/**
 * Business directory: list with filters, near me / area, load more (FR-BUS-1/2).
 * `fixedKind` locks the kind (e.g. "food" for /food). `renderPrimary(value, onChange)`
 * replaces the category chips with the page's own main choice (cuisines on /food);
 * `sheetExtras` adds page-specific filters to the Filters sheet (price, veg-friendly).
 */
export function BusinessDirectory({ fixedKind, title: fixedTitle, intro: fixedIntro, renderPrimary, sheetExtras, emptyIcon = Store }) {
  const { t, i18n } = useTranslation();
  const { tree, isSuccess: categoriesReady, isError: categoriesFailed } = useCategoryTree('business');
  const [searchParams, setSearchParams] = useSearchParams();
  const { area, coords } = useLocationContext();

  // Services: providers and repair professionals only, browsed by group and type.
  const servicesMode = !fixedKind && searchParams.get('kind') === 'service';
  const groups = useMemo(() => (servicesMode ? serviceGroups(tree) : []), [servicesMode, tree]);

  const filters = useMemo(() => {
    const f = {};
    for (const k of FILTER_KEYS) {
      const v = searchParams.get(k);
      if (v) f[k] = v;
    }
    if (f.kind && !KINDS.includes(f.kind)) delete f.kind;
    if (fixedKind) delete f.kind;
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
  }, [searchParams, coords, fixedKind, tree, servicesMode, groups]);

  const params = useMemo(() => {
    const p = { ...filters };
    if (fixedKind) p.kind = fixedKind;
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
  }, [filters, coords, area, fixedKind, servicesMode, groups]);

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

  // Name the page after what was chosen (e.g. "Local Businesses" from the Home tile).
  const main = servicesMode ? undefined : tree.find((m) => m.id === filters.categoryId);
  const feature = servicesMode ? SERVICES.config : featureConfig(main);
  const title =
    fixedTitle ??
    (main ? categoryName(main, i18n.language) : filters.kind === 'service' ? t('business.servicesTitle') : t('pages.businesses'));
  const subtitle =
    fixedIntro ?? (main ? t('intro.category', { name: categoryName(main, i18n.language) }) : filters.kind === 'service' ? t('intro.services') : t('intro.businesses'));
  const loading = query.isPending;
  // Filters the person chose (not the feature itself), for "Clear filters" on an empty list.
  const chosen = ['subcategoryId', 'openNow', 'isVerified', 'cuisine', 'priceRange', 'isVegFriendly'].filter((k) => filters[k]);

  return (
    <>
      {/* Compact top on every listing: back, title and a short line, search, then Near me / All areas. */}
      <ListHeader title={title} subtitle={subtitle}>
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
          fixedKind={fixedKind}
          primary={renderPrimary?.(filters, update)}
          sheetExtras={sheetExtras}
          total={query.isError ? undefined : total}
          loading={loading}
        />

        {loading ? (
          <ListSkeleton rows={4} />
        ) : query.isError ? (
          <ErrorState error={query.error} onRetry={() => query.refetch()} />
        ) : items.length === 0 ? (
          <EmptyState
            icon={emptyIcon}
            title={t('business.emptyTitle')}
            body={t('business.emptyBody')}
            action={
              chosen.length > 0 ? (
                <Button variant="secondary" onClick={() => update(Object.fromEntries(chosen.map((k) => [k, undefined])))}>
                  {t('business.clearFilters')}
                </Button>
              ) : (
                <Link to="/manage/new" className="text-sm font-semibold text-primary-dark hover:underline">
                  {t('submit.ctaBody')}
                </Link>
              )
            }
          />
        ) : (
          <>
            <ul className="-mt-3 grid grid-cols-1 md:grid-cols-2 md:gap-x-8">
              {items.map((b) => (
                <li key={b.id} className="min-w-0 border-b border-gray-100">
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

        <Link
          to="/manage/new"
          className="mt-2 flex items-center gap-3 rounded-card bg-brand-50 p-4 ring-1 ring-brand-200 hover:bg-brand-100"
        >
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand-700 text-white">
            <Plus className="h-5 w-5" aria-hidden="true" />
          </span>
          <span className="flex flex-col">
            <span className="font-bold text-ink">{t('submit.ctaTitle')}</span>
            <span className="text-sm text-ink-muted">{t('submit.ctaBody')}</span>
          </span>
        </Link>
      </div>
    </>
  );
}

/** /businesses */
export default function BusinessListPage() {
  return <BusinessDirectory />;
}
