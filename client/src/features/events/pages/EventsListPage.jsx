import { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { CalendarDays, Megaphone, Plus } from 'lucide-react';
import { Link } from 'react-router-dom';
import { ListHeader } from '../../../components/ui/Header.jsx';
import { EmptyAction, FeatureCta } from '../../../components/ui/FeatureCta.jsx';
import { ResultBar } from '../../../components/ui/ResultBar.jsx';
import { ListSkeleton } from '../../../components/ui/Skeleton.jsx';
import { EmptyState } from '../../../components/ui/EmptyState.jsx';
import { ErrorState } from '../../../components/ui/ErrorState.jsx';
import { Button } from '../../../components/ui/Button.jsx';
import { useLocationContext } from '../../../app/providers/LocationProvider.jsx';
import { EventFilters } from '../components/EventFilters.jsx';
import { EventCard } from '../components/EventCard.jsx';
import { useEventsList } from '../api.js';
import { cn } from '../../../lib/cn.js';

const FILTER_KEYS = ['categoryId', 'adCategory', 'from', 'to', 'includePast'];
const TABS = [
  { kind: undefined, key: 'ads.tabs.all' },
  { kind: 'event', key: 'ads.tabs.events' },
  { kind: 'ad', key: 'ads.tabs.ads' },
];
/** Filters that belong to one tab only; switching tabs drops the others. */
const TAB_FILTERS = { event: ['categoryId', 'from', 'to', 'includePast'], ad: ['adCategory'], all: ['from', 'to', 'includePast'] };

/**
 * /events - Events & Ads: one list with All / Events / Ads tabs (?kind=event|ad).
 * Events keep their date range, category and area filters (FR-EVT-1); ads show
 * while valid and are labelled "Ad" everywhere.
 */
export default function EventsListPage() {
  const { t } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const { area, coords } = useLocationContext();
  const kind = ['event', 'ad'].includes(searchParams.get('kind')) ? searchParams.get('kind') : undefined;

  const filters = useMemo(() => Object.fromEntries(FILTER_KEYS.map((k) => [k, searchParams.get(k) ?? undefined]).filter(([, v]) => v)), [searchParams]);
  const params = useMemo(() => {
    const allowed = TAB_FILTERS[kind ?? 'all'];
    const p = Object.fromEntries(Object.entries(filters).filter(([k]) => allowed.includes(k)));
    if (kind) p.kind = kind;
    if (coords) Object.assign(p, { lat: coords.lat, lng: coords.lng, radiusKm: 10 });
    else if (area) p.area = area;
    return p;
  }, [filters, coords, area, kind]);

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
  const selectTab = (k) => {
    const next = new URLSearchParams(searchParams);
    for (const f of FILTER_KEYS) if (!TAB_FILTERS[k ?? 'all'].includes(f)) next.delete(f);
    if (k) next.set('kind', k);
    else next.delete('kind');
    setSearchParams(next, { replace: true });
  };
  const submitTo = kind ? `/events/submit?type=${kind}` : '/events/submit';
  const ctaKey = kind === 'ad' ? 'ads.cta' : kind === 'event' ? 'feature.events.cta' : 'ads.ctaAny';
  const emptyTitle =
    kind === 'ad' ? t('ads.emptyTitle') : filters.from || filters.to || filters.includePast ? t('feature.events.emptyPast') : kind === 'event' ? t('feature.events.emptyTitle') : t('ads.emptyAll');

  return (
    <>
      <ListHeader title={t('pages.events')} subtitle={t('feature.events.subtitle')} photo="events">
      </ListHeader>
      <div className="page-wide flex flex-col gap-3 px-4 pb-4 pt-3">
        <div className="flex items-center gap-2">
          <div role="tablist" aria-label={t('ads.tabs.label')} className="flex flex-1 rounded-full bg-white p-1 ring-1 ring-line">
            {TABS.map((tab) => {
              const on = tab.kind === kind;
              return (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={on}
                  onClick={() => selectTab(tab.kind)}
                  className={cn(
                    'flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-full px-2 text-[14px] font-semibold transition-colors',
                    on ? 'bg-primary text-white shadow-sm' : 'text-heading hover:bg-primary-light',
                  )}
                >
                  {tab.kind === 'event' && <CalendarDays className="h-4 w-4" aria-hidden="true" />}
                  {tab.kind === 'ad' && <Megaphone className="h-4 w-4" aria-hidden="true" />}
                  {t(tab.key)}
                </button>
              );
            })}
          </div>
          <Link
            to={submitTo}
            aria-label={t(ctaKey)}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary text-white shadow-card hover:bg-primary-dark"
          >
            <Plus className="h-5 w-5" aria-hidden="true" />
          </Link>
        </div>
        <EventFilters value={filters} onChange={update} kind={kind} />
        <ResultBar count={total} loading={query.isPending || query.isError} />
        {query.isPending ? (
          <ListSkeleton rows={4} />
        ) : query.isError ? (
          <ErrorState error={query.error} onRetry={() => query.refetch()} />
        ) : items.length === 0 ? (
          <EmptyState
            icon={kind === 'ad' ? Megaphone : CalendarDays}
            title={emptyTitle}
            body={filters.categoryId || filters.adCategory || filters.from || filters.to ? t('feature.common.tryOtherFilters') : null}
            action={<EmptyAction to={submitTo}>{t(ctaKey)}</EmptyAction>}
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
          <FeatureCta to={submitTo} title={t(ctaKey)} body={t('feature.events.ctaBody')} />
        )}
      </div>
    </>
  );
}
