import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ChevronLeft, LayoutGrid, Plus, Search, SlidersHorizontal, X } from 'lucide-react';
import { useLocationContext } from '../../../app/providers/LocationProvider.jsx';
import { ListSearch } from '../../../components/ui/Header.jsx';
import { LocationBar } from '../../../components/ui/LocationBar.jsx';
import { Photo } from '../../../components/ui/Photo.jsx';
import { Skeleton } from '../../../components/ui/Skeleton.jsx';
import { EmptyState } from '../../../components/ui/EmptyState.jsx';
import { ErrorState } from '../../../components/ui/ErrorState.jsx';
import { Button } from '../../../components/ui/Button.jsx';
import { Modal } from '../../../components/ui/Modal.jsx';
import { usePageTitle } from '../../../lib/usePageTitle.js';
import { cn } from '../../../lib/cn.js';
import { useMarketListings } from '../../marketplace/api.js';
import { HousingCard } from '../components/HousingCard.jsx';
import { HOUSING, SORTS, countFilters, readFilters, toParams } from '../housing.js';

const focusRing = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2';
const iconBtn = cn('flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-heading transition-colors hover:bg-primary-light', focusRing);
const pill = (on) =>
  cn(
    'inline-flex min-h-[36px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-[13px] font-semibold transition-colors',
    on ? 'bg-primary text-white' : 'bg-white text-heading ring-1 ring-inset ring-line hover:ring-primary/50',
    focusRing,
  );

/** One round category tile (as on Services): photo or the grid icon for "All", name below. */
function TypeTile({ label, photo, active, onClick }) {
  return (
    <li className="w-[84px] shrink-0 snap-start sm:w-[96px]">
      <button type="button" onClick={onClick} aria-pressed={active} className={cn('group flex w-full flex-col items-center gap-1.5 rounded-xl py-1', focusRing)}>
        <span className={cn('flex h-[64px] w-[64px] items-center justify-center overflow-hidden rounded-full ring-2 ring-offset-2 transition sm:h-[72px] sm:w-[72px]', active ? 'ring-primary' : 'ring-transparent group-hover:ring-primary/30')}>
          {photo ? (
            <Photo name={photo} sizes="80px" className="h-full w-full rounded-full bg-gray-100" imgClassName="transition-transform duration-300 group-hover:scale-[1.06]" />
          ) : (
            <span className={cn('flex h-full w-full items-center justify-center rounded-full', active ? 'bg-primary text-white' : 'bg-primary-light text-primary')}>
              <LayoutGrid className="h-7 w-7" strokeWidth={1.8} aria-hidden="true" />
            </span>
          )}
        </span>
        <span className={cn('line-clamp-3 w-full hyphens-auto text-center text-[11.5px] font-semibold leading-tight [overflow-wrap:anywhere]', active ? 'text-primary-dark' : 'text-heading')}>{label}</span>
      </button>
    </li>
  );
}

/** The filter sheet: every filter of the screen, applied together. */
function FilterSheet({ config, open, onClose, value, onApply, focus }) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(value);
  useEffect(() => {
    if (open) setDraft(value);
  }, [open, value]);
  useEffect(() => {
    if (open && focus) document.getElementById(`hf-${focus}`)?.scrollIntoView?.({ block: 'start' });
  }, [open, focus]);
  const toggle = (key, v, multi) => {
    setDraft((d) => {
      const next = { ...d };
      if (multi) {
        const list = (d[key] ?? '').split(',').filter(Boolean);
        const after = list.includes(v) ? list.filter((x) => x !== v) : [...list, v];
        if (after.length) next[key] = after.join(',');
        else delete next[key];
      } else if (d[key] === v) delete next[key];
      else next[key] = v;
      return next;
    });
  };
  const optionLabel = (f, o) => (o === 'true' ? t(`housing.filters.${f.key}.label`) : t(`housing.filters.${f.label ?? f.key}.${o}`));
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('housing.filtersTitle')}
      footer={
        <div className="flex gap-2">
          <Button variant="secondary" onClick={() => setDraft({})} fullWidth>
            {t('housing.clearAll')}
          </Button>
          <Button onClick={() => onApply(draft)} fullWidth>
            {t('housing.showResults')}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-5">
        {config.filters.map((f) => (
          <fieldset key={f.key} id={`hf-${f.key}`} className="flex flex-col gap-2">
            <legend className="mb-2 text-[14px] font-bold text-heading">{t(`housing.filters.${f.label ?? f.key}.title`)}</legend>
            <div className="flex flex-wrap gap-2">
              {f.options.map((o) => {
                const on = f.multi ? (draft[f.key] ?? '').split(',').includes(o) : draft[f.key] === o;
                return (
                  <button key={o} type="button" aria-pressed={on} onClick={() => toggle(f.key, o, f.multi)} className={pill(on)}>
                    {f.multi ? t(`market.options.facilities.${o}`) : optionLabel(f, o)}
                  </button>
                );
              })}
            </div>
          </fieldset>
        ))}
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-[14px] font-bold text-heading">{t('housing.sortTitle')}</legend>
          <div className="flex flex-wrap gap-2">
            {SORTS.map((s) => {
              const on = (draft.sort ?? 'newest') === s;
              return (
                <button key={s} type="button" aria-pressed={on} onClick={() => setDraft((d) => ({ ...d, sort: s === 'newest' ? undefined : s }))} className={pill(on)}>
                  {t(`housing.sort.${s}`)}
                </button>
              );
            })}
          </div>
        </fieldset>
      </div>
    </Modal>
  );
}

function CardSkeleton() {
  return (
    <div className="flex gap-3 rounded-card bg-white p-3 ring-1 ring-line" aria-hidden="true">
      <Skeleton className="aspect-[4/5] w-[6.75rem] shrink-0 rounded-xl sm:w-36" />
      <div className="flex flex-1 flex-col gap-2 pt-1">
        <Skeleton className="h-4 w-3/4" />
        <Skeleton className="h-5 w-1/3" />
        <Skeleton className="h-3 w-1/2" />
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
 * Hostels (/hostels) or Rents (/rents): back, title and search; round category tiles;
 * filter button with the chosen filters as removable chips; then the ads with Contact owner,
 * WhatsApp and View details; load more on scroll. Owners post from here (reviewed by the
 * team like every ad) and manage their ads under My ads.
 */
export function HousingPage({ kind }) {
  const config = HOUSING[kind];
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { area } = useLocationContext();
  const q = searchParams.get('q') ?? '';
  const type = config.types.find((x) => x.key === searchParams.get('type') && !x.opensFilters) ?? null;
  const filters = useMemo(() => readFilters(config, searchParams), [config, searchParams]);
  const [searchOpen, setSearchOpen] = useState(Boolean(q));
  const [sheet, setSheet] = useState({ open: false, focus: null });
  const title = type ? t(`housing.${kind}.types.${type.key}`) : t(`housing.${kind}.title`);
  usePageTitle(title);

  const update = (patch) => {
    const next = new URLSearchParams(searchParams);
    for (const [k, v] of Object.entries(patch)) {
      if (!v) next.delete(k);
      else next.set(k, v);
    }
    setSearchParams(next, { replace: true });
  };
  const applyFilters = (draft) => {
    const patch = Object.fromEntries([...config.filters.map((f) => [f.key, undefined]), ['sort', undefined]]);
    update({ ...patch, ...draft });
    setSheet({ open: false, focus: null });
  };

  const params = useMemo(() => {
    const p = toParams(config, type, filters);
    if (q) p.q = q;
    if (area) p.area = area;
    return p;
  }, [config, type, filters, q, area]);
  const query = useMarketListings(params);
  const items = query.data?.pages.flatMap((p) => p.data) ?? [];
  const total = query.data?.pages[0]?.meta?.total ?? 0;
  const sentinel = useLoadMoreOnView(query);
  const loading = query.isPending;
  const chosenCount = countFilters(filters);
  const filtered = Boolean(q || type || chosenCount);

  // The chosen filters as chips (tap to remove).
  const chips = [];
  for (const f of config.filters) {
    const v = filters[f.key];
    if (!v) continue;
    if (f.multi) {
      for (const o of v.split(',')) {
        const rest = v.split(',').filter((x) => x !== o).join(',');
        chips.push({ id: `${f.key}-${o}`, label: t(`market.options.facilities.${o}`), remove: () => update({ [f.key]: rest }) });
      }
    } else {
      chips.push({ id: f.key, label: v === 'true' ? t(`housing.filters.${f.key}.label`) : t(`housing.filters.${f.label ?? f.key}.${v}`), remove: () => update({ [f.key]: undefined }) });
    }
  }
  const postTo = `/marketplace/create?category=${config.category}`;

  return (
    <>
      <header className="sticky top-0 z-30 border-b border-line bg-white/95 pt-[max(env(safe-area-inset-top),6px)] backdrop-blur supports-[backdrop-filter]:bg-white/90">
        <div className="page-wide flex min-h-[56px] items-center gap-1 px-2 sm:px-4">
          <button type="button" onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/hostels-rents'))} aria-label={t('nav.back')} className={iconBtn}>
            <ChevronLeft className="h-6 w-6" aria-hidden="true" />
          </button>
          <h1 className="min-w-0 flex-1 truncate text-center font-display text-[19px] font-bold tracking-[-0.01em] text-heading">{title}</h1>
          <button type="button" onClick={() => setSearchOpen((o) => !o)} aria-expanded={searchOpen} aria-label={t(searchOpen ? 'housing.closeSearch' : `housing.${kind}.openSearch`)} className={iconBtn}>
            {searchOpen ? <X className="h-[22px] w-[22px]" aria-hidden="true" /> : <Search className="h-[22px] w-[22px]" aria-hidden="true" />}
          </button>
        </div>
        {searchOpen && (
          <div className="page-wide px-4 pb-3">
            <ListSearch value={q} placeholder={t(`housing.${kind}.searchPlaceholder`)} onSearch={(v) => update({ q: v })} />
          </div>
        )}
      </header>

      <div className="page-wide flex flex-col gap-3 pb-28 pt-3 lg:pb-24">
        <nav aria-label={t(`housing.${kind}.categoriesLabel`)}>
          <ul className="no-scrollbar flex snap-x gap-1.5 overflow-x-auto px-3 pb-1 sm:gap-2 sm:px-4">
            <TypeTile label={t(`housing.${kind}.types.all`)} active={!type} onClick={() => update({ type: '' })} />
            {config.types.map((x) => (
              <TypeTile
                key={x.key}
                label={t(`housing.${kind}.types.${x.key}`)}
                photo={x.photo}
                active={type?.key === x.key}
                onClick={() => (x.opensFilters ? setSheet({ open: true, focus: x.opensFilters }) : update({ type: x.key }))}
              />
            ))}
          </ul>
        </nav>

        <div role="group" aria-label={t('housing.chosenFilters')} className="no-scrollbar flex gap-2 overflow-x-auto px-4">
          <button type="button" onClick={() => setSheet({ open: true, focus: null })} className={pill(chosenCount > 0)} aria-haspopup="dialog">
            <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
            {chosenCount > 0 ? t('housing.filtersCount', { count: chosenCount }) : t('housing.filtersButton')}
          </button>
          {chips.map((c) => (
            <button key={c.id} type="button" onClick={c.remove} className={pill(false)} aria-label={t('housing.removeFilter', { name: c.label })}>
              {c.label}
              <X className="h-3.5 w-3.5 text-meta" aria-hidden="true" />
            </button>
          ))}
        </div>

        <div className="flex flex-col gap-3 px-4">
          <LocationBar nearMe={false} />
          {!loading && !query.isError && (
            <p className="text-[12.5px] text-meta" aria-live="polite">
              {t(`housing.${kind}.count`, { count: total })}
            </p>
          )}

          {loading ? (
            <div className="grid gap-3 md:grid-cols-2" aria-busy="true">
              {Array.from({ length: 4 }, (_, i) => (
                <CardSkeleton key={i} />
              ))}
            </div>
          ) : query.isError ? (
            <ErrorState error={query.error} onRetry={() => query.refetch()} />
          ) : items.length === 0 ? (
            <EmptyState
              icon={config.icon}
              title={t(`housing.${kind}.emptyTitle`)}
              body={filtered ? t('feature.common.tryOtherFilters') : area ? t('feature.common.tryOtherArea') : t(`housing.${kind}.emptyBody`)}
              action={
                filtered ? (
                  <Button variant="secondary" size="sm" onClick={() => setSearchParams(new URLSearchParams(), { replace: true })}>
                    {t('business.clearFilters')}
                  </Button>
                ) : (
                  <Link to={postTo} className="font-semibold text-primary hover:underline">
                    {t(`housing.${kind}.post`)}
                  </Link>
                )
              }
            />
          ) : (
            <>
              <ul className="grid gap-3 md:grid-cols-2 md:gap-4" aria-label={title}>
                {items.map((l) => (
                  <li key={l.id} className="min-w-0">
                    <HousingCard listing={l} kind={kind} fallbackPhoto={(config.types.find((x) => x.params?.subcategory === l.subcategory) ?? {}).photo ?? config.fallbackPhoto} />
                  </li>
                ))}
              </ul>
              <div ref={sentinel} />
              {query.hasNextPage && (
                <Button variant="secondary" onClick={() => query.fetchNextPage()} loading={query.isFetchingNextPage} loadingText={t('loading.loadingMore')} fullWidth>
                  {t('common.loadMore')}
                </Button>
              )}
            </>
          )}
        </div>
      </div>

      {/* Owners post a hostel or a property here; every ad is reviewed before it goes live. */}
      <Link
        to={postTo}
        className="fixed bottom-[calc(5.75rem+env(safe-area-inset-bottom))] right-4 z-40 inline-flex min-h-[52px] items-center gap-2 rounded-full bg-primary px-5 text-[15px] font-bold text-white shadow-post transition-colors hover:bg-primary-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 lg:bottom-8 lg:right-8"
      >
        <Plus className="h-5 w-5" aria-hidden="true" />
        {t(`housing.${kind}.post`)}
      </Link>

      <FilterSheet config={config} open={sheet.open} focus={sheet.focus} onClose={() => setSheet({ open: false, focus: null })} value={filters} onApply={applyFilters} />
    </>
  );
}
