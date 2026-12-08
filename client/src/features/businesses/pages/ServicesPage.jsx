import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  BadgeCheck,
  ChevronLeft,
  Heart,
  LayoutGrid,
  MapPin,
  MessageCircle,
  Phone,
  Search,
  Star,
  Wrench,
  X,
} from 'lucide-react';
import { useLocationContext } from '../../../app/providers/LocationProvider.jsx';
import { ListSearch } from '../../../components/ui/Header.jsx';
import { LocationBar } from '../../../components/ui/LocationBar.jsx';
import { Photo } from '../../../components/ui/Photo.jsx';
import { SmartImage } from '../../../components/ui/SmartImage.jsx';
import { Skeleton } from '../../../components/ui/Skeleton.jsx';
import { EmptyState } from '../../../components/ui/EmptyState.jsx';
import { ErrorState } from '../../../components/ui/ErrorState.jsx';
import { Button } from '../../../components/ui/Button.jsx';
import { FeatureCta } from '../../../components/ui/FeatureCta.jsx';
import { useToast } from '../../../components/ui/Toast.jsx';
import { errorMessageKey } from '../../../lib/apiClient.js';
import { cldUrl } from '../../../lib/cloudinary.js';
import { telUrl, whatsappUrl } from '../../../lib/geo.js';
import { track } from '../../../lib/analytics.js';
import { usePageTitle } from '../../../lib/usePageTitle.js';
import { cn } from '../../../lib/cn.js';
import { useSaved } from '../../favorites/api.js';
import { useRequireLogin } from '../../engagement/ItemActions.jsx';
import { useCategoryTree } from '../../categories/api.js';
import { useBusinessList } from '../api.js';
import { serviceGroups } from '../featureConfig.js';
import { SERVICE_CHIPS, openStatus, serviceTypes, typeOf } from '../services.js';

const focusRing =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2';
const iconBtn = cn(
  'flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-heading transition-colors hover:bg-primary-light',
  focusRing,
);

/** Back, the title in the middle, search on the right (opens the search box below). */
function ServicesHeader({ title, searchOpen, onToggleSearch, children }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  usePageTitle(title);
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-white/95 pt-[max(env(safe-area-inset-top),6px)] backdrop-blur supports-[backdrop-filter]:bg-white/90">
      <div className="page-wide flex min-h-[56px] items-center gap-1 px-2 sm:px-4">
        <button
          type="button"
          onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/'))}
          aria-label={t('nav.back')}
          className={iconBtn}
        >
          <ChevronLeft className="h-6 w-6" aria-hidden="true" />
        </button>
        <h1 className="min-w-0 flex-1 truncate text-center font-display text-[19px] font-bold tracking-[-0.01em] text-heading">
          {title}
        </h1>
        <button
          type="button"
          onClick={onToggleSearch}
          aria-expanded={searchOpen}
          aria-label={t(searchOpen ? 'svc.closeSearch' : 'svc.openSearch')}
          className={iconBtn}
        >
          {searchOpen ? (
            <X className="h-[22px] w-[22px]" aria-hidden="true" />
          ) : (
            <Search className="h-[22px] w-[22px]" aria-hidden="true" />
          )}
        </button>
      </div>
      {children}
    </header>
  );
}

/** One round category tile: photo (or the grid icon for "All"), name below; the chosen one ringed. */
function TypeTile({ label, photo, active, onClick }) {
  return (
    <li className="w-[76px] shrink-0 snap-start sm:w-[88px]">
      <button
        type="button"
        onClick={onClick}
        aria-pressed={active}
        className={cn('group flex w-full flex-col items-center gap-1.5 rounded-xl py-1', focusRing)}
      >
        <span
          className={cn(
            'flex h-[64px] w-[64px] items-center justify-center overflow-hidden rounded-full ring-2 ring-offset-2 transition sm:h-[72px] sm:w-[72px]',
            active ? 'ring-primary' : 'ring-transparent group-hover:ring-primary/30',
          )}
        >
          {photo ? (
            <Photo
              name={photo}
              sizes="80px"
              className="h-full w-full rounded-full bg-gray-100"
              imgClassName="transition-transform duration-300 group-hover:scale-[1.06]"
            />
          ) : (
            <span
              className={cn(
                'flex h-full w-full items-center justify-center rounded-full',
                active ? 'bg-primary text-white' : 'bg-primary-light text-primary',
              )}
            >
              <LayoutGrid className="h-7 w-7" strokeWidth={1.8} aria-hidden="true" />
            </span>
          )}
        </span>
        <span
          className={cn(
            'line-clamp-2 w-full text-center text-[11.5px] font-semibold leading-tight',
            active ? 'text-primary-dark' : 'text-heading',
          )}
        >
          {label}
        </span>
      </button>
    </li>
  );
}

/** Heart on a provider: save / unsave (visitors are sent to log in first). */
function SaveProvider({ business: b }) {
  const { t } = useTranslation();
  const toast = useToast();
  const { saved, toggle, pending, ready } = useSaved('business', b.id);
  const requireLogin = useRequireLogin();
  const onClick = requireLogin(async () => {
    try {
      await toggle();
      toast.success(t(saved ? 'saved.removed' : 'saved.added'));
    } catch (err) {
      toast.error(t('toasts.saveFailed'), { description: t(errorMessageKey(err)) });
    }
  });
  return (
    <button
      type="button"
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onClick();
      }}
      disabled={pending || !ready}
      aria-pressed={saved}
      aria-label={`${t(saved ? 'svc.unsave' : 'svc.save')} - ${b.name}`}
      className={cn(
        '-mr-1.5 -mt-1.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-meta transition-colors hover:text-red-600 disabled:opacity-60',
        focusRing,
      )}
    >
      <Heart className={cn('h-5 w-5', saved && 'fill-red-500 text-red-500')} aria-hidden="true" />
    </button>
  );
}

const statusTone = { open: 'text-emerald-700', closed: 'text-red-600', unknown: 'text-meta' };

/** A provider: photo on the left; name, place, open status, then Call and WhatsApp. The card opens the provider's page. */
export function ProviderCard({ business: b, types }) {
  const { t, i18n } = useTranslation();
  const type = typeOf(b, types);
  const status = openStatus(b, t, i18n.language);
  const place = [b.area, b.addressLine].filter(Boolean)[0];
  const fallback = type ? (
    <Photo name={type.photo} sizes="160px" className="h-full w-full bg-gray-100" />
  ) : (
    <span className="flex h-full w-full items-center justify-center bg-primary-light text-primary">
      <Wrench className="h-8 w-8" aria-hidden="true" />
    </span>
  );
  const contact = (e) => {
    e.stopPropagation();
    track('contact_click', 'business', b.id);
  };
  return (
    // Phones: photo and details side by side, Call / WhatsApp across the card below; wider: the buttons under the details.
    <article className="relative grid min-w-0 grid-cols-[6.75rem_minmax(0,1fr)] gap-x-3 gap-y-2.5 rounded-card bg-white p-3 shadow-card ring-1 ring-line transition-shadow hover:ring-primary/40 min-[400px]:grid-cols-[7.5rem_minmax(0,1fr)] sm:grid-cols-[9rem_minmax(0,1fr)] sm:grid-rows-[1fr_auto]">
      <div className="relative aspect-[4/5] w-full self-start overflow-hidden rounded-xl bg-gray-100 sm:row-span-2">
        {b.photo?.url ? (
          <SmartImage
            src={cldUrl(b.photo.url, { w: 320, h: 400 })}
            alt=""
            width={320}
            height={400}
            className="h-full w-full"
            imgClassName="h-full w-full object-cover"
            fallback={fallback}
          />
        ) : (
          fallback
        )}
      </div>
      <div className="flex min-w-0 flex-col gap-1">
        <div className="flex items-start gap-1">
          <h3 className="min-w-0 flex-1 text-[15.5px] font-bold leading-snug text-heading">
            {/* The whole card opens the provider (stretched link); buttons sit above it. */}
            <Link
              to={`/businesses/${b.slug}`}
              className="line-clamp-2 after:absolute after:inset-0 after:rounded-card focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-primary"
            >
              {b.name}
            </Link>
          </h3>
          <span className="relative z-10">
            <SaveProvider business={b} />
          </span>
        </div>
        {(b.isVerified || b.ratingCount > 0) && (
          <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px]">
            {b.isVerified && (
              <span className="inline-flex items-center gap-0.5 font-semibold text-primary">
                <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />
                {t('svc.verified')}
              </span>
            )}
            {b.ratingCount > 0 && (
              <span className="inline-flex items-center gap-0.5 font-semibold text-heading">
                <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" aria-hidden="true" />
                {b.ratingAvg.toFixed(1)}
                <span className="font-normal text-meta">({b.ratingCount})</span>
              </span>
            )}
          </p>
        )}
        {place && (
          <p className="flex min-w-0 items-center gap-1 text-[12.5px] text-meta">
            <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">{place}</span>
          </p>
        )}
        <p className={cn('text-[12.5px] font-semibold', statusTone[status.tone])}>{status.text}</p>
      </div>
      {(b.contact?.phone || b.contact?.whatsapp) && (
        <div className="relative z-10 col-span-2 grid grid-cols-2 gap-2 self-end sm:col-span-1 sm:col-start-2">
          {b.contact?.phone ? (
            <a
              href={telUrl(b.contact.phone)}
              onClick={contact}
              aria-label={`${t('business.call')} - ${b.name}`}
              className={cn(
                'inline-flex min-h-[40px] min-w-0 items-center justify-center gap-1.5 rounded-full bg-primary px-2 text-[13px] font-bold text-white transition-colors hover:bg-primary-dark',
                focusRing,
              )}
            >
              <Phone className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="truncate">{t('business.call')}</span>
            </a>
          ) : (
            <span />
          )}
          {b.contact?.whatsapp && (
            <a
              href={whatsappUrl(b.contact.whatsapp)}
              onClick={contact}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`${t('business.whatsapp')} - ${b.name}`}
              className={cn(
                'inline-flex min-h-[40px] min-w-0 items-center justify-center gap-1.5 rounded-full px-2 text-[13px] font-bold text-emerald-700 ring-1 ring-inset ring-emerald-600/60 transition-colors hover:bg-emerald-50',
                focusRing,
              )}
            >
              <MessageCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="truncate">{t('business.whatsapp')}</span>
            </a>
          )}
        </div>
      )}
    </article>
  );
}

function ProviderSkeleton() {
  return (
    <div className="flex gap-3 rounded-card bg-white p-3 ring-1 ring-line" aria-hidden="true">
      <Skeleton className="aspect-[4/5] w-[6.75rem] shrink-0 rounded-xl sm:w-36" />
      <div className="flex flex-1 flex-col gap-2 pt-1">
        <Skeleton className="h-4 w-3/4" />
        <Skeleton className="h-3 w-1/2" />
        <Skeleton className="h-3 w-2/5" />
        <Skeleton className="mt-auto h-9 w-full rounded-full" />
      </div>
    </div>
  );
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
    <>
      <ServicesHeader
        title={title}
        searchOpen={searchOpen}
        onToggleSearch={() => setSearchOpen((o) => !o)}
      >
        {searchOpen && (
          <div className="page-wide px-4 pb-3">
            <ListSearch
              value={q}
              placeholder={t('svc.searchPlaceholder')}
              onSearch={(v) => update({ q: v })}
            />
          </div>
        )}
      </ServicesHeader>

      <div className="page-wide flex flex-col gap-3 pb-6 pt-3">
        <nav aria-label={t('svc.categoriesLabel')}>
          {!treeReady && !treeFailed ? (
            <div className="flex gap-3 overflow-hidden px-4" aria-busy="true">
              {Array.from({ length: 6 }, (_, i) => (
                <Skeleton key={i} className="h-[64px] w-[64px] shrink-0 rounded-full" />
              ))}
            </div>
          ) : (
            <ul className="no-scrollbar flex snap-x gap-1.5 overflow-x-auto px-3 pb-1 sm:gap-2 sm:px-4">
              <TypeTile
                label={t('svc.types.all')}
                active={!type}
                onClick={() => update({ type: '' })}
              />
              {types.map((x) => (
                <TypeTile
                  key={x.key}
                  label={t(`svc.types.${x.key}`)}
                  photo={x.photo}
                  active={type?.key === x.key}
                  onClick={() => update({ type: x.key })}
                />
              ))}
            </ul>
          )}
        </nav>

        <div
          role="group"
          aria-label={t('svc.filtersLabel')}
          className="no-scrollbar flex gap-2 overflow-x-auto px-4"
        >
          {SERVICE_CHIPS.map((c) => (
            <button
              key={c.key}
              type="button"
              aria-pressed={chip.key === c.key}
              onClick={() => update({ show: c.key === 'all' ? '' : c.key })}
              className={cn(
                'inline-flex min-h-[36px] shrink-0 items-center whitespace-nowrap rounded-full px-4 text-[13px] font-semibold transition-colors',
                chip.key === c.key
                  ? 'bg-primary text-white'
                  : 'bg-white text-heading ring-1 ring-inset ring-line hover:ring-primary/50',
                focusRing,
              )}
            >
              {t(`svc.chips.${c.key}`)}
            </button>
          ))}
        </div>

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
              <ul className="grid gap-3 md:grid-cols-2 md:gap-4" aria-label={title}>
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
    </>
  );
}
