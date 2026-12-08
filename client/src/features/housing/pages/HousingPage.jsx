import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Plus, SlidersHorizontal, X } from 'lucide-react';
import { useLocationContext } from '../../../app/providers/LocationProvider.jsx';
import { ListSearch } from '../../../components/ui/Header.jsx';
import { LocationBar } from '../../../components/ui/LocationBar.jsx';
import { ChipBar, CircleRow, CircleTile, FeatureListHeader, FeaturePage, listCard, pillChip } from '../../../components/ui/FeatureList.jsx';
import { Skeleton } from '../../../components/ui/Skeleton.jsx';
import { EmptyState } from '../../../components/ui/EmptyState.jsx';
import { ErrorState } from '../../../components/ui/ErrorState.jsx';
import { Button } from '../../../components/ui/Button.jsx';
import { Modal } from '../../../components/ui/Modal.jsx';
import { useMarketListings } from '../../marketplace/api.js';
import { HousingCard } from '../components/HousingCard.jsx';
import { HOUSING, SORTS, countFilters, readFilters, toParams } from '../housing.js';

const pill = pillChip;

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
    <div className={listCard} aria-hidden="true">
      <Skeleton className="aspect-[7/10] w-[88px] shrink-0 rounded-xl min-[360px]:w-[100px] min-[400px]:w-[112px] sm:w-[140px]" />
      <div className="flex flex-1 flex-col gap-2 pt-1">
        <Skeleton className="h-4 w-3/4" />
        <Skeleton className="h-4 w-1/3" />
        <Skeleton className="h-3 w-1/2" />
        <Skeleton className="mt-auto h-10 w-full rounded-xl" />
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
  const [searchParams, setSearchParams] = useSearchParams();
  const { area } = useLocationContext();
  const q = searchParams.get('q') ?? '';
  const type = config.types.find((x) => x.key === searchParams.get('type') && !x.opensFilters) ?? null;
  const filters = useMemo(() => readFilters(config, searchParams), [config, searchParams]);
  const [searchOpen, setSearchOpen] = useState(Boolean(q));
  const [sheet, setSheet] = useState({ open: false, focus: null });
  const title = type ? t(`housing.${kind}.types.${type.key}`) : t(`housing.${kind}.title`);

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
    <FeaturePage>
      <FeatureListHeader
        title={title}
        backTo="/hostels-rents"
        search={{ open: searchOpen, onToggle: () => setSearchOpen((o) => !o), openLabel: t(`housing.${kind}.openSearch`), closeLabel: t('housing.closeSearch') }}
      >
        {searchOpen && <ListSearch value={q} placeholder={t(`housing.${kind}.searchPlaceholder`)} onSearch={(v) => update({ q: v })} />}
      </FeatureListHeader>

      <div className="page-wide flex flex-col gap-3 pb-28 pt-1 lg:pb-24">
        <CircleRow label={t(`housing.${kind}.categoriesLabel`)}>
          <CircleTile label={t(`housing.${kind}.types.all`)} active={!type} onClick={() => update({ type: '' })} />
          {config.types.map((x) => (
            <CircleTile
              key={x.key}
              label={t(`housing.${kind}.types.${x.key}`)}
              photo={x.photo}
              active={type?.key === x.key}
              onClick={() => (x.opensFilters ? setSheet({ open: true, focus: x.opensFilters }) : update({ type: x.key }))}
            />
          ))}
        </CircleRow>

        <ChipBar label={t('housing.chosenFilters')}>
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
        </ChipBar>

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
              <ul className="grid gap-3.5 md:grid-cols-2 md:gap-4" aria-label={title}>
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
        className="fixed bottom-[calc(5.75rem+env(safe-area-inset-bottom))] right-4 z-40 inline-flex min-h-[46px] items-center gap-1.5 rounded-full bg-primary px-4 text-[14px] font-bold text-white shadow-post transition-colors hover:bg-primary-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 lg:bottom-8 lg:right-8"
      >
        <Plus className="h-5 w-5" aria-hidden="true" />
        {t(`housing.${kind}.post`)}
      </Link>

      <FilterSheet config={config} open={sheet.open} focus={sheet.focus} onClose={() => setSheet({ open: false, focus: null })} value={filters} onApply={applyFilters} />
    </FeaturePage>
  );
}
