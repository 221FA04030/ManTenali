import { Suspense, lazy, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ArrowUpDown,
  BusFront,
  CircleAlert,
  CircleDot,
  Clock,
  ExternalLink,
  Gauge,
  Locate,
  MapPin,
  Navigation,
  RotateCw,
  Route as RouteIcon,
  Search,
  ShieldCheck,
  WifiOff,
  X,
} from 'lucide-react';
import { ChipBar, FeatureListHeader, FeaturePage, focusRing, pillChip } from '../../../components/ui/FeatureList.jsx';
import { EmptyState } from '../../../components/ui/EmptyState.jsx';
import { Button } from '../../../components/ui/Button.jsx';
import { Skeleton } from '../../../components/ui/Skeleton.jsx';
import { formatRelative, formatTime } from '../../../lib/format.js';
import { cn } from '../../../lib/cn.js';
import { useAuth } from '../../auth/AuthContext.jsx';
import { isStaff } from '../../auth/access.js';
import { transportFailure, useLiveBuses, useTransportNetwork, useTrip } from '../api.js';
import { countByStatus, filterRoutes, placeSuggestions, searchBuses, sortBuses, STAFF_LINKS, statusStyle } from '../transport.js';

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

/** Running (green), Stopped (amber) or Offline (grey). */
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
 * /transport/where-is-my-bus - Where Is My Bus, native in Mana Vignan: find a bus by From / To,
 * pick a route, see every bus on the road live on a map with its status, and for a chosen bus
 * its next stop, arrival times and stop timeline; then every route with its stops.
 *
 * All data comes from this app's API (modules/transport), which reads the Where Is My Bus
 * service with the student's own Mana Vignan session: no second sign-in, no frame. The
 * search, route and bus are kept in the address, so Back and sharing a link work.
 */
export default function WhereIsMyBusPage() {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const lang = i18n.language;
  const now = useNow();
  const online = useOnline();
  const [params, setParams] = useSearchParams();
  const routeId = params.get('route') ?? undefined;
  const tripId = params.get('bus') ?? undefined;
  const urlFrom = params.get('from') ?? '';
  const urlTo = params.get('to') ?? '';
  // What is typed in From / To lives here, so every key shows at once; the address follows a moment
  // later. (Writing each key straight to the address dropped letters: a router navigation is async.)
  const [typed, setTyped] = useState({ from: urlFrom, to: urlTo });
  const { from, to } = typed;
  const [refit, setRefit] = useState(0);
  const detailRef = useRef(null);

  const network = useTransportNetwork();
  const live = useLiveBuses();
  const trip = useTrip(tripId);

  const routes = useMemo(() => network.data?.routes ?? [], [network.data]);
  const routesById = useMemo(() => new Map(routes.map((r) => [r.id, r])), [routes]);
  const allBuses = useMemo(() => sortBuses(live.data?.buses ?? []), [live.data]);
  const route = routes.find((r) => r.id === routeId);
  const onRoute = useMemo(() => (routeId ? allBuses.filter((b) => b.routeId === routeId) : allBuses), [allBuses, routeId]);
  const found = useMemo(() => searchBuses(onRoute, { from, to }, routesById), [onRoute, from, to, routesById]);
  const buses = found.buses;
  const selected = tripId ? (allBuses.find((b) => b.tripId === tripId) ?? trip.data ?? null) : null;
  const counts = countByStatus(buses);
  // Trips are open but no phone has sent GPS lately: say so, rather than "unavailable".
  const noLiveGps = buses.length > 0 && counts.running + counts.stopped === 0;
  const places = useMemo(() => placeSuggestions({ routes, stops: network.data?.stops ?? [], buses: allBuses }), [routes, network.data, allBuses]);

  const set = useCallback(
    (patch) =>
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          for (const [k, v] of Object.entries(patch)) (v ? next.set(k, v) : next.delete(k));
          return next;
        },
        { replace: true },
      ),
    [setParams],
  );
  // The address changed from outside (Back, a shared link): show its search.
  const written = useRef({ from: urlFrom, to: urlTo });
  useEffect(() => {
    if (urlFrom === written.current.from && urlTo === written.current.to) return;
    written.current = { from: urlFrom, to: urlTo };
    setTyped({ from: urlFrom, to: urlTo });
  }, [urlFrom, urlTo]);
  // Typing: keep the search in the address once the keys stop, so Back and sharing a link work.
  useEffect(() => {
    if (from === written.current.from && to === written.current.to) return undefined;
    const timer = setTimeout(() => {
      written.current = { from, to };
      set({ from, to, bus: undefined });
    }, 250);
    return () => clearTimeout(timer);
  }, [from, to, set]);
  const chooseBus = (id, { scroll = false } = {}) => {
    const next = id === tripId ? undefined : id;
    set({ bus: next });
    // From the list, bring the map and the bus's details into view (the list is below them).
    if (next && scroll) requestAnimationFrame(() => detailRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' }));
  };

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
  // One place typed: show the routes that serve it. Both (or none): every route.
  const onePlace = [from, to].filter((v) => v.trim()).length === 1 ? from.trim() || to.trim() : '';
  const listedRoutes = route ? [route] : filterRoutes(routes, onePlace);

  return (
    <FeaturePage>
      <FeatureListHeader title={t('transport.wimb.title')} backTo="/transport" />
      <div className="page-wide flex flex-col gap-3 pb-10 pt-1">
        <LiveLine online={online} stale={stale} fetchedAt={live.data?.fetchedAt} refreshing={live.isFetching} now={now} lang={lang} hidden={loading || failed} />

        <div className="px-4">
          <TripSearch from={from} to={to} places={places} onChange={(patch) => setTyped((prev) => ({ ...prev, ...patch }))} />
        </div>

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
            <TransportUnavailable
              reason={transportFailure(live.error)}
              retrying={live.isFetching}
              onRetry={() => {
                live.refetch();
                if (network.isError) network.refetch();
                if (tripId && trip.isError) trip.refetch();
              }}
            />
          ) : (
            <>
              <div ref={detailRef} className="flex scroll-mt-20 flex-col gap-3">
                <section aria-label={t('transport.mapLabel')} className={cn(card, 'relative z-0 h-[42vh] min-h-[260px] overflow-hidden md:h-[52vh]')}>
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
                        onSelectBus={(id) => chooseBus(id)}
                        fitKey={`${routeId ?? 'all'}|${tripId ?? ''}|${journey ? 'j' : ''}|${from}|${to}|${refit}`}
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

                {selected ? <BusDetail bus={selected} journey={journey} trip={trip} onClose={() => set({ bus: undefined })} now={now} lang={lang} /> : null}
              </div>

              {loading ? (
                <div className="flex flex-col gap-3">
                  <Skeleton className="h-20 w-full" />
                  <Skeleton className="h-20 w-full" />
                </div>
              ) : (
                <section aria-labelledby="wimb-buses" className="flex flex-col gap-2.5">
                  <h2 id="wimb-buses" className="mt-1 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 font-display text-[17px] font-bold text-heading">
                    <span>{route ? t('transport.busesOnRoute', { route: route.name }) : t('transport.busesNow')}</span>
                    <span className="flex gap-1.5 text-[12px] font-semibold" aria-label={t('transport.countsLabel')}>
                      <span className="text-success">{t('transport.count.running', { count: counts.running })}</span>
                      <span aria-hidden="true" className="text-meta">·</span>
                      <span className="text-amber-700">{t('transport.count.stopped', { count: counts.stopped })}</span>
                      <span aria-hidden="true" className="text-meta">·</span>
                      <span className="text-meta">{t('transport.count.offline', { count: counts.offline })}</span>
                    </span>
                  </h2>
                  {found.searching && !found.exact && buses.length > 0 && (
                    <p role="status" className="rounded-xl bg-primary-light px-3 py-2 text-[13px] text-heading">
                      {t('transport.search.noMatch')}
                    </p>
                  )}
                  {noLiveGps && (
                    <p role="status" className="flex items-start gap-2 rounded-xl bg-surface-soft px-3 py-2 text-[13px] text-heading">
                      <BusFront className="mt-0.5 h-4 w-4 shrink-0 text-meta" aria-hidden="true" />
                      {t('transport.noLiveGps')}
                    </p>
                  )}
                  {buses.length === 0 ? (
                    <EmptyState icon={BusFront} title={t('transport.noBuses.title')} body={t('transport.noBuses.body')} className="py-8" />
                  ) : (
                    <ul className="flex flex-col gap-2.5" aria-live="polite">
                      {buses.map((b) => (
                        <li key={b.tripId}>
                          <BusCard bus={b} selected={b.tripId === tripId} onSelect={() => chooseBus(b.tripId, { scroll: true })} now={now} lang={lang} />
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              )}

              {!loading && <RouteList routes={listedRoutes} total={routes.length} failed={network.isError && !network.data} onPick={(id) => set({ route: id, bus: undefined })} />}
            </>
          )}

          {/* Drivers and transport admins sign in on Where Is My Bus itself; students never need these links. */}
          {isStaff(user) && <StaffLinks />}
        </div>
      </div>
    </FeaturePage>
  );
}

/**
 * Bus tracking could not be loaded: what is going on in plain words (the bus service is starting,
 * it cannot be reached, or this phone is offline). A server without TRANSPORT_API_URL is an outage
 * to students too: the setup detail is for operators (server log and /health), not this screen and a Retry that sends
 * the request again and shows it is doing so. Live data is also polled again on its own.
 */
function TransportUnavailable({ reason, retrying, onRetry }) {
  const { t } = useTranslation();
  const key = ['waking', 'offline'].includes(reason) ? reason : 'unreachable';
  const Icon = key === 'offline' ? WifiOff : key === 'waking' ? Clock : CircleAlert;
  return (
    <div role="alert" className={cn(card, 'flex flex-col items-center gap-3 px-6 py-10 text-center')}>
      <span className={cn('flex h-14 w-14 items-center justify-center rounded-2xl', key === 'waking' ? 'bg-primary-light text-primary' : key === 'unreachable' ? 'bg-red-50 text-red-600' : 'bg-gray-100 text-ink-muted')}>
        <Icon className="h-7 w-7" aria-hidden="true" />
      </span>
      <h2 className="text-base font-bold text-ink">{t(`transport.failure.${key}.title`)}</h2>
      <p className="max-w-xs text-sm text-ink-muted">{t(`transport.failure.${key}.body`)}</p>
      <Button variant="secondary" onClick={onRetry} loading={retrying} loadingText={t('transport.failure.retrying')}>
        <RotateCw className="h-4 w-4" aria-hidden="true" />
        {t('common.retry')}
      </Button>
    </div>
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

/** From / To, with place suggestions and a swap button; filters the buses below as you type. */
function TripSearch({ from, to, places, onChange }) {
  const { t } = useTranslation();
  const listId = useId();
  const field = 'h-11 w-full min-w-0 rounded-xl bg-surface-soft pl-9 pr-10 text-[14.5px] text-heading placeholder:text-meta focus:outline-none focus:ring-2 focus:ring-primary [&::-webkit-search-cancel-button]:hidden';
  const input = (name, value, Icon, label, placeholder) => (
    <div className="relative">
      <Icon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-primary" aria-hidden="true" />
      <input
        type="search"
        aria-label={label}
        list={listId}
        value={value}
        onChange={(e) => onChange({ [name]: e.target.value.slice(0, 80) })}
        placeholder={placeholder}
        autoComplete="off"
        enterKeyHint="search"
        className={field}
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange({ [name]: '' })}
          aria-label={t('transport.search.clear', { field: label })}
          className={cn('absolute right-1 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full text-meta', focusRing)}
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      )}
    </div>
  );
  return (
    <form role="search" aria-label={t('transport.search.label')} onSubmit={(e) => e.preventDefault()} className={cn(card, 'flex items-center gap-2 p-3')}>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        {input('from', from, Navigation, t('transport.search.from'), t('transport.search.fromPlaceholder'))}
        {input('to', to, MapPin, t('transport.search.to'), t('transport.search.toPlaceholder'))}
      </div>
      <button
        type="button"
        onClick={() => onChange({ from: to, to: from })}
        aria-label={t('transport.search.swap')}
        className={cn('flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary-light text-primary hover:bg-primary/15', focusRing)}
      >
        <ArrowUpDown className="h-5 w-5" aria-hidden="true" />
      </button>
      <datalist id={listId}>
        {places.map((p) => (
          <option key={p} value={p} />
        ))}
      </datalist>
    </form>
  );
}

function BusCard({ bus, selected, onSelect, now, lang }) {
  const { t } = useTranslation();
  const ends = bus.startPoint && bus.destination ? `${bus.startPoint} → ${bus.destination}` : null;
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
        <span className="truncate text-[13px] text-heading">{bus.routeName || ends}</span>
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
  const ends = bus.startPoint && bus.destination ? `${bus.startPoint} → ${bus.destination}` : null;
  // A trip driven without a saved route has a position but no stops, so no arrival times.
  const hasTimes = Boolean(journey && (journey.stops.length || next || journey.etaAt));
  return (
    <section aria-label={t('transport.detailLabel', { plate: bus.plateNumber })} className={cn(card, 'flex flex-col gap-3 p-4')}>
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="flex items-center gap-2 font-display text-[18px] font-bold text-heading">
            <span className="truncate">{bus.plateNumber}</span>
            <StatusBadge status={bus.status} />
          </h2>
          <p className="truncate text-[13px] text-meta">{bus.routeName || ends}</p>
          <p className="mt-0.5 flex items-center gap-1 text-[12px] text-meta">
            <Clock className="h-3 w-3" aria-hidden="true" />
            {bus.gps === 'waiting' || !bus.lastFixAt ? t('transport.waitingGps') : t('transport.updated', { when: formatRelative(bus.lastFixAt, lang, now) })}
          </p>
        </div>
        <button type="button" onClick={onClose} aria-label={t('transport.closeDetail')} className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-surface-soft text-heading', focusRing)}>
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      {trip.isPending ? (
        <Skeleton className="h-16 w-full" />
      ) : trip.isError && !journey ? (
        <p className="text-[13px] text-meta">{trip.error?.status === 404 ? t('transport.tripEnded') : t('transport.etaUnavailable')}</p>
      ) : journey && !hasTimes ? (
        <p className="rounded-xl bg-surface-soft px-3 py-2 text-[13px] text-meta">{t('transport.noStopTimes')}</p>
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
                  <span className="shrink-0 text-[12.5px] text-meta">{s.passed ? t('transport.passed') : s.etaAt ? formatTime(s.etaAt, lang) : ''}</span>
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

/** Each route with its stops in order; "Show on map" picks that route. */
function RouteList({ routes, total, failed, onPick }) {
  const { t } = useTranslation();
  return (
    <section aria-labelledby="wimb-routes" className="mt-2 flex flex-col gap-2.5">
      <h2 id="wimb-routes" className="font-display text-[17px] font-bold text-heading">
        {t('transport.routesSection')}
      </h2>
      {failed ? (
        <p className="text-[12.5px] text-meta">{t('transport.routesUnavailable')}</p>
      ) : total === 0 ? (
        <p className={cn(card, 'flex items-start gap-3 p-3.5 text-[13px] text-meta')}>
          <RouteIcon className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
          {t('transport.noRoutes')}
        </p>
      ) : routes.length === 0 ? (
        <p className={cn(card, 'flex items-start gap-3 p-3.5 text-[13px] text-meta')}>
          <Search className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
          {t('transport.noRouteMatch')}
        </p>
      ) : (
        routes.map((r) => (
          <details key={r.id} className={cn(card, 'group p-3.5')} open={routes.length === 1}>
            <summary className={cn('flex cursor-pointer list-none items-center gap-3 rounded-lg', focusRing)}>
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-light text-primary" aria-hidden="true">
                <RouteIcon className="h-5 w-5" />
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate font-semibold text-heading">{r.name}</span>
                <span className="text-[12.5px] text-meta">
                  {[
                    t('transport.stopsCount', { count: r.stops.length }),
                    Number.isFinite(r.distanceKm) && t('transport.km', { km: r.distanceKm }),
                    Number.isFinite(r.estimatedMinutes) && t('transport.aboutMinutes', { count: r.estimatedMinutes }),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </span>
            </summary>
            {r.stops.length > 0 && (
              <ol className="ml-5 mt-3 border-l-2 border-primary/25 pl-4" aria-label={t('transport.routeStops', { route: r.name })}>
                {r.stops.map((s, i) => (
                  <li key={s.id ?? i} className="relative py-1 text-[13.5px] text-heading">
                    <span aria-hidden="true" className="absolute -left-[23px] top-1/2 h-3 w-3 -translate-y-1/2 rounded-full border-2 border-white bg-primary" />
                    {s.name}
                  </li>
                ))}
              </ol>
            )}
            <button
              type="button"
              onClick={() => onPick(r.id)}
              className={cn('mt-3 inline-flex h-10 items-center gap-1.5 rounded-full bg-primary-light px-4 text-[13px] font-semibold text-primary-dark hover:bg-primary/15', focusRing)}
            >
              <MapPin className="h-4 w-4" aria-hidden="true" />
              {t('transport.showRoute')}
            </button>
          </details>
        ))
      )}
    </section>
  );
}

/** Drivers and transport administrators keep their own Where Is My Bus sign-in, in a new tab. */
function StaffLinks() {
  const { t } = useTranslation();
  const link = cn(
    'inline-flex min-h-[44px] items-center gap-1.5 rounded-full px-3.5 text-[13px] font-semibold text-primary-dark ring-1 ring-inset ring-primary/30 hover:bg-primary-light',
    focusRing,
  );
  return (
    <aside aria-label={t('transport.staff.label')} className="mt-4 flex flex-col gap-2 rounded-2xl bg-white/60 p-3.5 ring-1 ring-black/[0.04]">
      <p className="flex items-center gap-2 text-[13px] text-meta">
        <ShieldCheck className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
        {t('transport.staff.body')}
      </p>
      <div className="flex flex-wrap gap-2">
        <a href={STAFF_LINKS.driver} target="_blank" rel="noopener noreferrer" className={link}>
          {t('transport.staff.driver')}
          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
        </a>
        <a href={STAFF_LINKS.admin} target="_blank" rel="noopener noreferrer" className={link}>
          {t('transport.staff.admin')}
          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
        </a>
      </div>
    </aside>
  );
}
