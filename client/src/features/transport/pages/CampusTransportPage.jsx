import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { BusFront, CircleDot, Clock, ExternalLink, Gauge, Locate, MapPin, Route as RouteIcon, WifiOff, X } from 'lucide-react';
import { ChipBar, FeatureListHeader, FeaturePage, focusRing, pillChip } from '../../../components/ui/FeatureList.jsx';
import { EmptyState } from '../../../components/ui/EmptyState.jsx';
import { ErrorState } from '../../../components/ui/ErrorState.jsx';
import { Skeleton } from '../../../components/ui/Skeleton.jsx';
import { formatRelative, formatTime } from '../../../lib/format.js';
import { cn } from '../../../lib/cn.js';
import { useLiveBuses, useTransportNetwork, useTrip } from '../api.js';
import { countByStatus, DRIVER_APP_URL, sortBuses, statusStyle } from '../transport.js';

const TransportMapInner = lazy(() => import('../components/TransportMapInner.jsx'));

const card = 'rounded-[20px] bg-white shadow-[0_2px_14px_rgba(23,32,51,0.08)] ring-1 ring-black/[0.03]';

/** Re-render every few seconds so "updated 12 seconds ago" stays true between polls. */
function useNow(ms = 5000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

function useOnline() {
  const [online, setOnline] = useState(() => typeof navigator === 'undefined' || navigator.onLine !== false);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);
  return online;
}

const STATUS_CHIP = {
  running: 'bg-success/10 text-success',
  stopped: 'bg-amber-100 text-amber-900',
  offline: 'bg-gray-100 text-gray-700',
};

/** Running (green), Stopped (amber) or Offline (grey), in the Badge shape. */
function StatusBadge({ status }) {
  const { t } = useTranslation();
  return (
    <span className={cn('inline-flex items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-0.5 text-[11px] font-semibold leading-4', STATUS_CHIP[status] ?? STATUS_CHIP.offline)}>
      <CircleDot className="h-3 w-3" aria-hidden="true" />
      {t(`transport.status.${status}`)}
    </span>
  );
}

/**
 * /transport - Campus Transport: the college buses live on a map, by route, with each bus's
 * status (Running, Stopped, Offline), and for a chosen bus its next stop, ETA and stop timeline.
 * Data comes from the Where Is My Bus service through this app's API (modules/transport); the
 * chosen route and bus are kept in the address, so Back and sharing work.
 */
export default function CampusTransportPage() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const now = useNow();
  const online = useOnline();
  const [params, setParams] = useSearchParams();
  const routeId = params.get('route') ?? undefined;
  const tripId = params.get('bus') ?? undefined;
  const [refit, setRefit] = useState(0);

  const network = useTransportNetwork();
  const live = useLiveBuses();
  const trip = useTrip(tripId);

  const routes = useMemo(() => network.data?.routes ?? [], [network.data]);
  const allBuses = useMemo(() => sortBuses(live.data?.buses ?? []), [live.data]);
  const route = routes.find((r) => r.id === routeId);
  const buses = useMemo(() => (routeId ? allBuses.filter((b) => b.routeId === routeId) : allBuses), [allBuses, routeId]);
  const selected = tripId ? (allBuses.find((b) => b.tripId === tripId) ?? trip.data ?? null) : null;
  const counts = countByStatus(buses);

  const set = (patch) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) (v ? next.set(k, v) : next.delete(k));
    setParams(next, { replace: true });
  };
  const chooseBus = (id) => set({ bus: id === tripId ? undefined : id });

  const labels = useMemo(
    () => ({ stop: t('transport.stop'), status: Object.fromEntries(['running', 'stopped', 'offline'].map((s) => [s, t(`transport.status.${s}`)])) }),
    [t],
  );
  const mapRoutes = route ? [route] : routes;
  const mapStops = route ? route.stops : (network.data?.stops ?? []);
  const journey = tripId && trip.data?.tripId === tripId ? trip.data.journey : null;

  const loading = live.isPending || network.isPending;
  const failed = live.isError && !live.data;
  const stale = live.data?.upstream === 'stale';
  const nothing = !loading && !failed && !routes.length && !allBuses.length;

  return (
    <FeaturePage>
      <FeatureListHeader title={t('transport.title')} backTo="/" />
      <div className="page-wide flex flex-col gap-3 pb-10 pt-1">
        <LiveLine online={online} stale={stale} fetchedAt={live.data?.fetchedAt} refreshing={live.isFetching} now={now} lang={lang} hidden={loading || failed} />

        {routes.length > 0 && (
          <ChipBar label={t('transport.routesLabel')}>
            <button type="button" aria-pressed={!routeId} className={pillChip(!routeId)} onClick={() => set({ route: undefined, bus: undefined })}>
              {t('transport.allRoutes')}
            </button>
            {routes.map((r) => (
              <button key={r.id} type="button" aria-pressed={routeId === r.id} className={pillChip(routeId === r.id)} onClick={() => set({ route: r.id, bus: undefined })}>
                {r.name}
              </button>
            ))}
          </ChipBar>
        )}

        <div className="flex flex-col gap-3 px-4">
          {failed ? (
            <ErrorState error={live.error} title={t('transport.unavailableTitle')} onRetry={() => live.refetch()} />
          ) : nothing ? (
            <EmptyState icon={BusFront} title={t('transport.emptyNetwork.title')} body={t('transport.emptyNetwork.body')} />
          ) : (
            <>
              <section aria-label={t('transport.mapLabel')} className={cn(card, 'relative z-0 h-[48vh] min-h-[280px] overflow-hidden')}>
                {loading ? (
                  <Skeleton className="h-full w-full rounded-none" />
                ) : (
                  <Suspense fallback={<Skeleton className="h-full w-full rounded-none" />}>
                    <TransportMapInner
                      routes={mapRoutes}
                      stops={mapStops}
                      buses={buses}
                      selectedTripId={tripId}
                      tripShape={journey?.shape}
                      tripStops={journey?.stops?.length ? journey.stops : undefined}
                      onSelectBus={chooseBus}
                      fitKey={`${routeId ?? 'all'}|${tripId ?? ''}|${journey ? 'j' : ''}|${refit}`}
                      labels={labels}
                    />
                  </Suspense>
                )}
                {!loading && (
                  <button
                    type="button"
                    onClick={() => setRefit((n) => n + 1)}
                    aria-label={t('transport.fitMap')}
                    className={cn('absolute bottom-3 right-3 z-[500] flex h-11 w-11 items-center justify-center rounded-full bg-white text-heading shadow-[0_2px_10px_rgba(23,32,51,0.2)]', focusRing)}
                  >
                    <Locate className="h-5 w-5" aria-hidden="true" />
                  </button>
                )}
              </section>

              {selected ? (
                <BusDetail bus={selected} journey={journey} trip={trip} onClose={() => set({ bus: undefined })} now={now} lang={lang} />
              ) : null}

              {loading ? (
                <div className="flex flex-col gap-3">
                  <Skeleton className="h-20 w-full" />
                  <Skeleton className="h-20 w-full" />
                </div>
              ) : (
                <>
                  <h2 className="mt-1 flex items-center justify-between font-display text-[17px] font-bold text-heading">
                    <span>{route ? t('transport.busesOnRoute', { route: route.name }) : t('transport.busesNow')}</span>
                    <span className="flex gap-1.5 text-[12px] font-semibold" aria-label={t('transport.countsLabel')}>
                      <span className="text-success">{t('transport.count.running', { count: counts.running })}</span>
                      <span aria-hidden="true" className="text-meta">·</span>
                      <span className="text-amber-700">{t('transport.count.stopped', { count: counts.stopped })}</span>
                      <span aria-hidden="true" className="text-meta">·</span>
                      <span className="text-meta">{t('transport.count.offline', { count: counts.offline })}</span>
                    </span>
                  </h2>
                  {buses.length === 0 ? (
                    <EmptyState icon={BusFront} title={t('transport.noBuses.title')} body={t('transport.noBuses.body')} className="py-8" />
                  ) : (
                    <ul className="flex flex-col gap-2.5" aria-live="polite">
                      {buses.map((b) => (
                        <li key={b.tripId}>
                          <BusCard bus={b} selected={b.tripId === tripId} onSelect={() => chooseBus(b.tripId)} now={now} lang={lang} />
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              )}

              {!loading && (route ? [route] : routes).length > 0 && <RouteList routes={route ? [route] : routes} />}
              {network.isError && !network.data && !loading && (
                <p className="text-[12.5px] text-meta">{t('transport.routesUnavailable')}</p>
              )}
            </>
          )}

          {DRIVER_APP_URL && (
            <a href={DRIVER_APP_URL} target="_blank" rel="noopener noreferrer" className={cn(card, 'flex min-h-[60px] items-center gap-3 p-3.5 hover:bg-surface-soft', focusRing)}>
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-light text-primary">
                <BusFront className="h-5 w-5" aria-hidden="true" />
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="font-semibold text-heading">{t('transport.driver.title')}</span>
                <span className="text-[13px] text-meta">{t('transport.driver.body')}</span>
              </span>
              <ExternalLink className="h-4 w-4 shrink-0 text-meta" aria-hidden="true" />
            </a>
          )}
        </div>
      </div>
    </FeaturePage>
  );
}

/** "Live · updated 8 seconds ago", or why the data may be old. */
function LiveLine({ online, stale, fetchedAt, refreshing, now, lang, hidden }) {
  const { t } = useTranslation();
  if (hidden) return null;
  const when = fetchedAt ? formatRelative(fetchedAt, lang, now) : '';
  if (!online || stale) {
    return (
      <p role="status" className="mx-4 flex items-center gap-2 rounded-xl bg-amber-50 px-3 py-2 text-[13px] font-medium text-amber-900 ring-1 ring-amber-200">
        <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
        {!online ? t('transport.offlineLine', { when }) : t('transport.staleLine', { when })}
      </p>
    );
  }
  return (
    <p role="status" className="mx-4 flex items-center gap-2 text-[12.5px] font-medium text-meta">
      <span className="relative flex h-2.5 w-2.5" aria-hidden="true">
        <span className={cn('absolute inline-flex h-full w-full rounded-full bg-success opacity-60', refreshing && 'motion-safe:animate-ping')} />
        <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-success" />
      </span>
      {t('transport.liveLine', { when })}
    </p>
  );
}

function BusCard({ bus, selected, onSelect, now, lang }) {
  const { t } = useTranslation();
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className={cn(card, 'flex w-full items-center gap-3 p-3 text-left transition-shadow hover:shadow-[0_6px_20px_rgba(23,32,51,0.12)]', selected && 'ring-2 ring-primary', focusRing)}
    >
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-white" style={{ background: statusStyle(bus.status).color }} aria-hidden="true">
        <BusFront className="h-5 w-5" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex items-center gap-2">
          <span className="truncate font-display text-[15px] font-bold text-heading">{bus.plateNumber}</span>
          <StatusBadge status={bus.status} />
        </span>
        <span className="truncate text-[13px] text-heading">{bus.routeName}</span>
        <span className="flex flex-wrap items-center gap-x-3 text-[12px] text-meta">
          <span className="inline-flex items-center gap-1">
            <Clock className="h-3 w-3" aria-hidden="true" />
            {bus.gps === 'waiting' || !bus.lastFixAt ? t('transport.waitingGps') : t('transport.updated', { when: formatRelative(bus.lastFixAt, lang, now) })}
          </span>
          {bus.status === 'running' && bus.speedKmh !== null && (
            <span className="inline-flex items-center gap-1">
              <Gauge className="h-3 w-3" aria-hidden="true" />
              {t('transport.speed', { kmh: bus.speedKmh })}
            </span>
          )}
        </span>
      </span>
    </button>
  );
}

/** The chosen bus: next stop and ETA, progress, and every stop with its ETA (or passed). */
function BusDetail({ bus, journey, trip, onClose, now, lang }) {
  const { t } = useTranslation();
  const next = journey?.nextStop;
  return (
    <section aria-label={t('transport.detailLabel', { plate: bus.plateNumber })} className={cn(card, 'flex flex-col gap-3 p-4')}>
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="flex items-center gap-2 font-display text-[18px] font-bold text-heading">
            <span className="truncate">{bus.plateNumber}</span>
            <StatusBadge status={bus.status} />
          </h2>
          <p className="truncate text-[13px] text-meta">{bus.routeName}</p>
        </div>
        <button type="button" onClick={onClose} aria-label={t('transport.closeDetail')} className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-surface-soft text-heading', focusRing)}>
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      {trip.isPending ? (
        <Skeleton className="h-16 w-full" />
      ) : trip.isError && !journey ? (
        <p className="text-[13px] text-meta">{trip.error?.status === 404 ? t('transport.tripEnded') : t('transport.etaUnavailable')}</p>
      ) : journey ? (
        <>
          {bus.status === 'offline' && <p className="rounded-xl bg-gray-100 px-3 py-2 text-[13px] text-ink-muted">{t('transport.offlineEta')}</p>}
          <dl className="grid grid-cols-2 gap-2">
            <div className="rounded-xl bg-primary-light px-3 py-2.5">
              <dt className="text-[12px] font-medium text-primary-dark">{t('transport.nextStop')}</dt>
              <dd className="truncate font-display text-[15px] font-bold text-heading">{next?.name || '—'}</dd>
              {Number.isFinite(next?.etaMinutes) && <dd className="text-[12.5px] text-heading">{t('transport.inMinutes', { count: next.etaMinutes })}</dd>}
            </div>
            <div className="rounded-xl bg-surface-soft px-3 py-2.5">
              <dt className="text-[12px] font-medium text-meta">{t('transport.arrivesEnd')}</dt>
              <dd className="font-display text-[15px] font-bold text-heading">{journey.etaAt ? formatTime(journey.etaAt, lang) : '—'}</dd>
              {Number.isFinite(journey.remainingKm) && <dd className="text-[12.5px] text-meta">{t('transport.kmLeft', { km: journey.remainingKm })}</dd>}
            </div>
          </dl>
          {Number.isFinite(journey.progressPercent) && (
            <div>
              <div className="h-2 overflow-hidden rounded-full bg-surface-soft" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={journey.progressPercent} aria-label={t('transport.progress')}>
                <div className="h-full rounded-full bg-primary" style={{ width: `${journey.progressPercent}%` }} />
              </div>
              {journey.currentPlace && (
                <p className="mt-1.5 flex items-center gap-1 text-[12.5px] text-meta">
                  <MapPin className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
                  {t('transport.near', { place: journey.currentPlace })}
                </p>
              )}
            </div>
          )}
          {journey.stops.length > 0 && (
            <ol className="flex flex-col" aria-label={t('transport.stopsLabel')}>
              {journey.stops.map((s, i) => (
                <li key={`${s.sequence ?? i}-${s.name}`} className="flex items-center gap-3 py-1.5">
                  <span aria-hidden="true" className={cn('h-3 w-3 shrink-0 rounded-full ring-2 ring-white', s.passed ? 'bg-gray-300' : 'bg-primary')} />
                  <span className={cn('min-w-0 flex-1 truncate text-[13.5px]', s.passed ? 'text-meta line-through decoration-gray-300' : 'font-semibold text-heading')}>{s.name}</span>
                  <span className="shrink-0 text-[12.5px] text-meta">
                    {s.passed ? t('transport.passed') : s.etaAt ? formatTime(s.etaAt, lang) : ''}
                  </span>
                </li>
              ))}
            </ol>
          )}
          <p className="text-[11.5px] text-meta">{t('transport.etaNote', { when: formatRelative(trip.data?.fetchedAt, lang, now) })}</p>
        </>
      ) : null}
    </section>
  );
}

/** Each route with its pickup points in order. */
function RouteList({ routes }) {
  const { t } = useTranslation();
  return (
    <section aria-label={t('transport.routesSection')} className="mt-2 flex flex-col gap-2.5">
      <h2 className="font-display text-[17px] font-bold text-heading">{t('transport.routesSection')}</h2>
      {routes.map((r) => (
        <details key={r.id} className={cn(card, 'group p-3.5')} open={routes.length === 1}>
          <summary className={cn('flex cursor-pointer list-none items-center gap-3 rounded-lg', focusRing)}>
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-light text-primary" aria-hidden="true">
              <RouteIcon className="h-5 w-5" />
            </span>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate font-semibold text-heading">{r.name}</span>
              <span className="text-[12.5px] text-meta">
                {[t('transport.stopsCount', { count: r.stops.length }), Number.isFinite(r.distanceKm) && t('transport.km', { km: r.distanceKm }), Number.isFinite(r.estimatedMinutes) && t('transport.aboutMinutes', { count: r.estimatedMinutes })].filter(Boolean).join(' · ')}
              </span>
            </span>
          </summary>
          {r.stops.length > 0 && (
            <ol className="ml-5 mt-3 border-l-2 border-primary/25 pl-4">
              {r.stops.map((s, i) => (
                <li key={s.id ?? i} className="relative py-1 text-[13.5px] text-heading">
                  <span aria-hidden="true" className="absolute -left-[23px] top-1/2 h-3 w-3 -translate-y-1/2 rounded-full border-2 border-white bg-primary" />
                  {s.name}
                </li>
              ))}
            </ol>
          )}
        </details>
      ))}
    </section>
  );
}
