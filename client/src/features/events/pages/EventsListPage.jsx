import { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { CalendarDays } from 'lucide-react';
import { ListHeader } from '../../../components/ui/Header.jsx';
import { EmptyAction, FeatureCta } from '../../../components/ui/FeatureCta.jsx';
import { ResultBar } from '../../../components/ui/ResultBar.jsx';
import { LocationBar } from '../../../components/ui/LocationBar.jsx';
import { ListSkeleton } from '../../../components/ui/Skeleton.jsx';
import { EmptyState } from '../../../components/ui/EmptyState.jsx';
import { ErrorState } from '../../../components/ui/ErrorState.jsx';
import { Button } from '../../../components/ui/Button.jsx';
import { useLocationContext } from '../../../app/providers/LocationProvider.jsx';
import { EventFilters } from '../components/EventFilters.jsx';
import { EventCard } from '../components/EventCard.jsx';
import { useEventsList } from '../api.js';

const FILTER_KEYS = ['categoryId', 'from', 'to', 'includePast'];

/** /events - upcoming events with date range, category and area filters (FR-EVT-1). */
export default function EventsListPage() {
  const { t } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const { area, coords } = useLocationContext();

  const filters = useMemo(() => Object.fromEntries(FILTER_KEYS.map((k) => [k, searchParams.get(k) ?? undefined]).filter(([, v]) => v)), [searchParams]);
  const params = useMemo(() => {
    const p = { ...filters };
    if (coords) Object.assign(p, { lat: coords.lat, lng: coords.lng, radiusKm: 10 });
    else if (area) p.area = area;
    return p;
  }, [filters, coords, area]);

  const query = useEventsList(params);
  const items = query.data?.pages.flatMap((pg) => pg.data) ?? [];
  const total = query.data?.pages[0]?.meta?.total ?? 0;

  const update = (patch) => {
    const next = new URLSearchParams(searchParams);
    for (const [k, v] of Object.entries(patch)) {
      if (v === undefined || v === '') next.delete(k);
      else next.set(k, v);
    }
    setSearchParams(next, { replace: true });
  };

  return (
    <>
      <ListHeader title={t('pages.events')} subtitle={t('feature.events.subtitle')} photo="events">
        <LocationBar />
      </ListHeader>
      <div className="page-wide flex flex-col gap-3 px-4 pb-4 pt-3">
        <EventFilters value={filters} onChange={update} />
        <ResultBar count={total} loading={query.isPending || query.isError} />
        {query.isPending ? (
          <ListSkeleton rows={4} />
        ) : query.isError ? (
          <ErrorState error={query.error} onRetry={() => query.refetch()} />
        ) : items.length === 0 ? (
          <EmptyState
            icon={CalendarDays}
            title={filters.from || filters.to || filters.includePast ? t('feature.events.emptyPast') : t('feature.events.emptyTitle')}
            body={filters.categoryId || filters.from || filters.to ? t('feature.common.tryOtherFilters') : null}
            action={<EmptyAction to="/events/submit">{t('feature.events.cta')}</EmptyAction>}
          />
        ) : (
          <>
            <ul className="card-list">
              {items.map((e) => (
                <li key={e.id}>
                  <EventCard event={e} />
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
        {!query.isPending && !query.isError && items.length > 0 && (
          <FeatureCta to="/events/submit" title={t('feature.events.cta')} body={t('feature.events.ctaBody')} />
        )}
      </div>
    </>
  );
}
