import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Wrench } from 'lucide-react';
import { useLocationContext } from '../../../app/providers/LocationProvider.jsx';
import { ListSearch } from '../../../components/ui/Header.jsx';
import { LocationBar } from '../../../components/ui/LocationBar.jsx';
import { Photo } from '../../../components/ui/Photo.jsx';
import { Skeleton } from '../../../components/ui/Skeleton.jsx';
import { EmptyState } from '../../../components/ui/EmptyState.jsx';
import { ErrorState } from '../../../components/ui/ErrorState.jsx';
import { Button } from '../../../components/ui/Button.jsx';
import { FeatureCta } from '../../../components/ui/FeatureCta.jsx';
import { ChipBar, CircleRow, CircleTile, FeaturePage, FeatureListHeader, pillChip } from '../../../components/ui/FeatureList.jsx';
import { PlaceCard, ProviderSkeleton } from '../components/PlaceCard.jsx';
import { useCategoryTree } from '../../categories/api.js';
import { useBusinessList } from '../api.js';
import { serviceGroups } from '../featureConfig.js';
import { SERVICE_CHIPS, serviceTypes, typeOf } from '../services.js';

/** A service provider: a PlaceCard, its service type's photo when it has none of its own. */
export function ProviderCard({ business: b, types }) {
  const type = typeOf(b, types);
  const fallback = type ? (
    <Photo name={type.photo} sizes="140px" className="h-full w-full bg-gray-100" />
  ) : (
    <span className="flex h-full w-full items-center justify-center bg-primary-light text-primary">
      <Wrench className="h-8 w-8" aria-hidden="true" />
    </span>
  );
  return <PlaceCard business={b} fallback={fallback} />;
}

/** Loads the next page when the end of the list scrolls into view (the button stays as a fallback). */
function useLoadMoreOnView(query) {
  const ref = useRef(null);
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = query;
  useEffect(() => {
    const el = ref.current;
    if (!el || !hasNextPage || typeof IntersectionObserver === 'undefined') return undefined;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting) && !isFetchingNextPage) fetchNextPage();
      },
      { rootMargin: '400px 0px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);
  return ref;
}

/**
 * /businesses?kind=service - local service providers: round category tiles, filter chips
 * (verified, top rated, most popular), search, then provider cards with Call / WhatsApp.
 * URL: type (a SERVICE_TYPES key), show (a chip), q.
 */
export function ServicesPage() {
  const { t } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const { area, coords } = useLocationContext();
  const { tree, isSuccess: treeReady, isError: treeFailed } = useCategoryTree('business');
  const types = useMemo(() => serviceTypes(tree), [tree]);
  const groups = useMemo(() => serviceGroups(tree), [tree]);

  const q = searchParams.get('q') ?? '';
  const type = types.find((x) => x.key === searchParams.get('type')) ?? null;
  const chip = SERVICE_CHIPS.find((c) => c.key === searchParams.get('show')) ?? SERVICE_CHIPS[0];
  const [searchOpen, setSearchOpen] = useState(Boolean(q));

  const update = (patch) => {
    const next = new URLSearchParams(searchParams);
    for (const [k, v] of Object.entries(patch)) {
      if (!v) next.delete(k);
      else next.set(k, v);
    }
    setSearchParams(next, { replace: true });
  };

  const params = useMemo(() => {
    const p = { kind: 'service', ...chip.params };
    if (q) p.q = q;
    // A type: its subcategories; "All": every Services group, never other kinds of service.
    if (type) p.categoryIds = type.ids.join(',');
    else if (groups.length) p.categoryIds = groups.map((g) => g.main.id).join(',');
    if (coords) {
      p.lat = coords.lat;
      p.lng = coords.lng;
      p.radiusKm = 10;
      p.sort ??= 'distance';
    } else if (area) {
      p.area = area;
    }
    return p;
  }, [chip, q, type, groups, coords, area]);

  // Waits for the categories, so it never briefly lists other kinds of service.
  const query = useBusinessList(params, { enabled: treeReady || treeFailed });
  const items = query.data?.pages.flatMap((p) => p.data) ?? [];
  const total = query.data?.pages[0]?.meta?.total ?? 0;
  const sentinel = useLoadMoreOnView(query);
  const loading = query.isPending;
  const title = type ? t(`svc.types.${type.key}`) : t('business.servicesTitle');
  const filtered = Boolean(q || type || chip.key !== 'all');

  return (
    <FeaturePage>
      <FeatureListHeader
        title={title}
        search={{ open: searchOpen, onToggle: () => setSearchOpen((o) => !o), openLabel: t('svc.openSearch'), closeLabel: t('svc.closeSearch') }}
      >
        {searchOpen && <ListSearch value={q} placeholder={t('svc.searchPlaceholder')} onSearch={(v) => update({ q: v })} />}
      </FeatureListHeader>

      <div className="page-wide flex flex-col gap-3 pb-6 pt-1">
        {!treeReady && !treeFailed ? (
          <div className="flex gap-4 overflow-hidden px-4 py-1" aria-busy="true" aria-label={t('svc.categoriesLabel')}>
            {Array.from({ length: 5 }, (_, i) => (
              <Skeleton key={i} className="h-[68px] w-[68px] shrink-0 rounded-full" />
            ))}
          </div>
        ) : (
          <CircleRow label={t('svc.categoriesLabel')}>
            <CircleTile label={t('svc.types.all')} active={!type} onClick={() => update({ type: '' })} />
            {types.map((x) => (
              <CircleTile key={x.key} label={t(`svc.types.${x.key}`)} photo={x.photo} active={type?.key === x.key} onClick={() => update({ type: x.key })} />
            ))}
          </CircleRow>
        )}

        <ChipBar label={t('svc.filtersLabel')}>
          {SERVICE_CHIPS.map((c) => (
            <button key={c.key} type="button" aria-pressed={chip.key === c.key} onClick={() => update({ show: c.key === 'all' ? '' : c.key })} className={pillChip(chip.key === c.key)}>
              {t(`svc.chips.${c.key}`)}
            </button>
          ))}
        </ChipBar>

        <div className="flex flex-col gap-3 px-4">
          <LocationBar />
          {!loading && !query.isError && (
            <p className="text-[12.5px] text-meta" aria-live="polite">
              {t('business.count', { count: total })}
              {area && !coords ? ` · ${area}` : ''}
            </p>
          )}

          {loading ? (
            <div className="grid gap-3 md:grid-cols-2" aria-busy="true">
              {Array.from({ length: 4 }, (_, i) => (
                <ProviderSkeleton key={i} />
              ))}
            </div>
          ) : query.isError ? (
            <ErrorState error={query.error} onRetry={() => query.refetch()} />
          ) : items.length === 0 ? (
            <EmptyState
              icon={Wrench}
              title={t('feature.services.emptyTitle')}
              body={
                filtered
                  ? t('feature.common.tryOtherFilters')
                  : area || coords
                    ? t('feature.common.tryOtherArea')
                    : null
              }
              action={
                filtered ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => update({ q: '', type: '', show: '' })}
                  >
                    {t('business.clearFilters')}
                  </Button>
                ) : null
              }
            />
          ) : (
            <>
              <ul className="grid gap-3.5 md:grid-cols-2 md:gap-4" aria-label={title}>
                {items.map((b) => (
                  <li key={b.id} className="min-w-0">
                    <ProviderCard business={b} types={types} />
                  </li>
                ))}
              </ul>
              <div ref={sentinel} />
              {query.hasNextPage && (
                <Button
                  variant="secondary"
                  onClick={() => query.fetchNextPage()}
                  loading={query.isFetchingNextPage}
                  loadingText={t('loading.loadingMore')}
                  fullWidth
                >
                  {t('common.loadMore')}
                </Button>
              )}
            </>
          )}

          {!loading && !query.isError && (
            <FeatureCta
              to="/manage/new"
              title={t('feature.services.cta')}
              body={t('feature.services.ctaBody')}
              className="mt-1"
            />
          )}
        </div>
      </div>
    </FeaturePage>
  );
}
