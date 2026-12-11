import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { MapPin, Plus, RotateCw } from 'lucide-react';
import { Section } from '../../../components/ui/Section.jsx';
import { SmartImage } from '../../../components/ui/SmartImage.jsx';
import { Photo } from '../../../components/ui/Photo.jsx';
import { Skeleton } from '../../../components/ui/Skeleton.jsx';
import { cldUrl } from '../../../lib/cloudinary.js';
import { cn } from '../../../lib/cn.js';
import { priceLabel } from '../../marketplace/marketUtils.js';
import { useRentalListings } from '../api.js';
import { postRentalPath, RENTALS, rentalPhoto } from '../vehicles.js';

const focusRing = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2';
/** Card width: about two and a half on a phone (so the row reads as scrollable), fixed on wider screens. */
const ITEM = 'w-[40%] min-w-[132px] max-w-[164px] shrink-0 snap-start sm:w-[156px]';
const ROW = 'no-scrollbar flex snap-x snap-mandatory scroll-px-4 gap-2.5 overflow-x-auto scroll-smooth px-4 pb-1 sm:gap-3';
/** 4:3 photo, requested at twice the largest card width. */
const IMG_W = 328;
const IMG_H = 246;
/** Cards shown on Home; View All opens the full rental screen. */
const MAX = 10;
const newest = (a, b) => new Date(b.postedAt ?? 0).getTime() - new Date(a.postedAt ?? 0).getTime();

/** One rent ad: photo (or a car / bike photo when it has none, or it fails), name, price per period, area. */
function RentalCard({ listing: l }) {
  const { t, i18n } = useTranslation();
  const fallback = <Photo name={rentalPhoto(l)} sizes="164px" className="h-full w-full bg-gray-100" imgClassName="h-full w-full object-cover" />;
  return (
    <li className={ITEM}>
      <Link
        to={`/marketplace/listing/${l.id}`}
        className={cn('group flex h-full flex-col overflow-hidden rounded-2xl bg-white shadow-card ring-1 ring-line transition duration-200 hover:-translate-y-0.5 hover:ring-primary/40 active:scale-[0.98]', focusRing)}
      >
        <span className="relative block aspect-[4/3] w-full overflow-hidden bg-gray-100">
          {l.image?.url ? (
            <SmartImage
              src={cldUrl(l.image.url, { w: IMG_W, h: IMG_H })}
              alt=""
              width={IMG_W}
              height={IMG_H}
              className="h-full w-full"
              imgClassName="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
              fallback={fallback}
            />
          ) : (
            fallback
          )}
        </span>
        <span className="flex flex-1 flex-col gap-0.5 px-2.5 pb-2.5 pt-2">
          <span className="line-clamp-2 text-[13px] font-semibold leading-snug text-heading group-hover:text-primary-dark">{l.title}</span>
          <span className="mt-auto truncate pt-0.5 font-display text-[14.5px] font-bold leading-tight text-primary-dark">{priceLabel(l, t, i18n.language)}</span>
          {l.area && (
            <span className="flex min-w-0 items-center gap-1 text-[11px] text-meta">
              <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span className="truncate">{l.area}</span>
            </span>
          )}
        </span>
      </Link>
    </li>
  );
}

/**
 * Home: Car Rents or Bike Rents, the newest approved rent ads of that kind as a sideways row of
 * small cards. Same data as the Car / Bike Rentals screens (useRentalListings: GET /marketplace/listings,
 * category vehicles, listing type rent; the server returns only live ads). A card opens the ad;
 * View All opens the rental screen.
 */
function RentalRail({ kind }) {
  const { t } = useTranslation();
  const rental = RENTALS[kind];
  const q = useRentalListings(rental.subcategories, {});
  const items = (q.data?.pages[0]?.data ?? []).slice().sort(newest).slice(0, MAX);
  const title = t(`home.rentals.${kind}.title`);
  const id = `home-rentals-${kind}`;
  return (
    <Section band="line" id={id} title={title} subtitle={t(`home.rentals.${kind}.subtitle`)} to={rental.to} className="pb-3">
      {q.isPending ? (
        <ul aria-label={title} aria-busy="true" className="no-scrollbar flex gap-2.5 overflow-hidden px-4 pb-1">
          {[0, 1, 2].map((i) => (
            <li key={i} className={cn(ITEM, 'overflow-hidden rounded-2xl bg-white shadow-card ring-1 ring-line')}>
              <Skeleton className="aspect-[4/3] w-full rounded-none" />
              <div className="flex flex-col gap-1.5 p-2.5">
                <Skeleton className="h-4 w-4/5" />
                <Skeleton className="h-4 w-2/5" />
                <Skeleton className="h-3 w-3/5" />
              </div>
            </li>
          ))}
        </ul>
      ) : q.isError && !items.length ? (
        <div className="mx-4 flex items-center justify-between gap-3 rounded-2xl bg-surface-soft p-4 ring-1 ring-line" role="alert">
          <p className="text-[13.5px] text-meta">{t('home.rentals.error')}</p>
          <button
            type="button"
            onClick={() => q.refetch()}
            aria-label={`${t('common.retry')} - ${title}`}
            className={cn('inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-full bg-white px-4 text-[13px] font-bold text-primary ring-1 ring-line hover:ring-primary/50', focusRing)}
          >
            <RotateCw className="h-4 w-4" aria-hidden="true" />
            {t('common.retry')}
          </button>
        </div>
      ) : items.length === 0 ? (
        <div className="mx-4 flex flex-col items-start gap-2 rounded-2xl bg-surface-soft p-4 ring-1 ring-line sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-[14px] font-bold text-heading">{t(`vehicles.empty.${kind}`)}</p>
            <p className="text-[13px] text-meta">{t('vehicles.empty.body')}</p>
          </div>
          <Link to={postRentalPath(kind)} className={cn('inline-flex min-h-[40px] items-center gap-1 rounded-full bg-primary px-4 text-[13px] font-bold text-white hover:bg-primary-dark', focusRing)}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            {t(`vehicles.post.title_${kind}`)}
          </Link>
        </div>
      ) : (
        <ul aria-label={title} className={ROW}>
          {items.map((l) => (
            <RentalCard key={l.id} listing={l} />
          ))}
        </ul>
      )}
    </Section>
  );
}

export const CarRentsSection = () => <RentalRail kind="cars" />;
export const BikeRentsSection = () => <RentalRail kind="bikes" />;
