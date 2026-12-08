import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { CarFront } from 'lucide-react';
import { useLocationContext } from '../../../app/providers/LocationProvider.jsx';
import { ListSearch } from '../../../components/ui/Header.jsx';
import { LocationBar } from '../../../components/ui/LocationBar.jsx';
import { EmptyState } from '../../../components/ui/EmptyState.jsx';
import { ErrorState } from '../../../components/ui/ErrorState.jsx';
import { Button } from '../../../components/ui/Button.jsx';
import { FeatureCta } from '../../../components/ui/FeatureCta.jsx';
import { ChipBar, CircleRow, CircleTile, FeatureListHeader, FeaturePage, pillChip } from '../../../components/ui/FeatureList.jsx';
import { QuickFilters } from '../../marketplace/components/MarketplaceFilters.jsx';
import { ListingList, ListingListSkeleton } from '../../marketplace/components/ListingCard.jsx';
import { useMarketCategories } from '../../marketplace/api.js';
import { useRentalListings } from '../api.js';
import { POST_RENTAL, RENTALS, RENTAL_KINDS, rentalPhoto } from '../vehicles.js';

/** Filters kept in the address (shareable, Back works). */
const KEYS = ['q', 'type', 'sort', 'condition', 'negotiable'];

/**
 * /bike-rentals and /car-rentals: rent ads for bikes (motorcycles and scooters) or cars, in the
 * shared list style: round photos to switch between Bike and Car Rentals, chips for the bike type
 * and sort / filters, then the ads as list cards with Call and WhatsApp. Real ads only.
 */
export default function VehicleRentalListPage({ kind }) {
  const { t } = useTranslation();
  const rental = RENTALS[kind];
  const [searchParams, setSearchParams] = useSearchParams();
  const { area } = useLocationContext();
  const categories = useMarketCategories();
  const f = useMemo(() => Object.fromEntries(KEYS.map((k) => [k, searchParams.get(k) ?? undefined]).filter(([, v]) => v)), [searchParams]);
  const type = rental.subcategories.length > 1 && rental.subcategories.includes(f.type) ? f.type : undefined;
  const filters = useMemo(() => {
    const { type: _type, ...rest } = f;
    return { ...rest, ...(area ? { area } : {}) };
  }, [f, area]);
  const query = useRentalListings(type ? [type] : rental.subcategories, filters);
  const items = query.data?.pages.flatMap((p) => p.data) ?? [];
  const total = query.data?.pages[0]?.meta?.total ?? 0;
  const [searchOpen, setSearchOpen] = useState(Boolean(f.q));
  const title = t(`vehicles.kinds.${kind}`);

  const update = (patch) => {
    const next = new URLSearchParams(searchParams);
    for (const [k, v] of Object.entries(patch)) {
      if (v === undefined || v === '' || v === null) next.delete(k);
      else next.set(k, String(v));
    }
    setSearchParams(next, { replace: true });
  };

  return (
    <FeaturePage>
      <FeatureListHeader
        title={title}
        backTo="/vehicle-rentals"
        search={{ open: searchOpen, onToggle: () => setSearchOpen((o) => !o), openLabel: t(`vehicles.openSearch.${kind}`), closeLabel: t('vehicles.closeSearch') }}
      >
        {searchOpen && <ListSearch value={f.q ?? ''} placeholder={t(`vehicles.searchPlaceholder.${kind}`)} onSearch={(v) => update({ q: v })} />}
      </FeatureListHeader>

      <div className="page-wide flex flex-col gap-3 pb-8 pt-1">
        {/* Bike Rentals and Car Rentals, as round photos: switch without going back. */}
        <CircleRow label={t('vehicles.kindsLabel')}>
          {RENTAL_KINDS.map((k) => (
            <CircleTile key={k} label={t(`vehicles.kinds.${k}`)} photo={RENTALS[k].photo} to={RENTALS[k].to} active={k === kind} />
          ))}
        </CircleRow>

        {rental.subcategories.length > 1 && (
          <ChipBar label={t('vehicles.typesLabel')}>
            <button type="button" aria-pressed={!type} className={pillChip(!type)} onClick={() => update({ type: undefined })}>
              {t('vehicles.types.all')}
            </button>
            {rental.subcategories.map((s) => (
              <button key={s} type="button" aria-pressed={type === s} className={pillChip(type === s)} onClick={() => update({ type: s })}>
                {t(`vehicles.types.${s}`)}
              </button>
            ))}
          </ChipBar>
        )}
        <ChipBar label={t('vehicles.filtersLabel')}>
          <QuickFilters value={f} onChange={update} chipClass={pillChip} />
        </ChipBar>

        <div className="flex flex-col gap-3 px-4">
          <LocationBar nearMe={false} />
          {query.isPending ? (
            <ListingListSkeleton />
          ) : query.isError && !items.length ? (
            <ErrorState error={query.error} onRetry={() => query.refetch()} />
          ) : !items.length ? (
            <EmptyState icon={CarFront} title={t(`vehicles.empty.${kind}`)} body={t('vehicles.empty.body')} />
          ) : (
            <>
              <p className="text-[12.5px] text-meta" aria-live="polite">
                {t(`vehicles.count.${kind}`, { count: total })}
              </p>
              <ListingList items={items} categories={categories.data} label={title} fallbackPhoto={rentalPhoto} />
              {query.hasNextPage && (
                <Button variant="secondary" onClick={() => query.fetchNextPage()} loading={query.isFetchingNextPage} loadingText={t('loading.loadingMore')} fullWidth>
                  {t('vehicles.loadMore')}
                </Button>
              )}
            </>
          )}
          <FeatureCta to={POST_RENTAL} title={t('vehicles.post.title')} body={t('vehicles.post.body')} />
        </div>
      </div>
    </FeaturePage>
  );
}
