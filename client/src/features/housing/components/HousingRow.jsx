import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { MapPin, Plus, RotateCw, UserRound } from 'lucide-react';
import { Section } from '../../../components/ui/Section.jsx';
import { Photo } from '../../../components/ui/Photo.jsx';
import { SmartImage } from '../../../components/ui/SmartImage.jsx';
import { Skeleton } from '../../../components/ui/Skeleton.jsx';
import { cldUrl } from '../../../lib/cloudinary.js';
import { cn } from '../../../lib/cn.js';
import { useHousingRow } from '../../marketplace/api.js';
import { attributeValue, priceLabel } from '../../marketplace/marketUtils.js';
import { AVAILABILITY_TONE as availabilityTone, HOUSING, roomType } from '../housing.js';

const focusRing = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2';
/** Card width: two and a bit on a phone (so the row reads as scrollable), fixed on wider screens. */
const ITEM = 'w-[47%] min-w-[156px] max-w-[192px] shrink-0 snap-start sm:w-[188px]';


/** One hostel or rental: photo with room availability, name, rent, place and distance, room type, owner. */
function HousingRowCard({ listing: l }) {
  const { t, i18n } = useTranslation();
  const a = l.attributes ?? {};
  const kind = (l.displayCategory ?? l.category) === 'hostels' ? 'hostels' : 'rents';
  const type = roomType(l);
  const place = [l.location?.area, a.distanceKm !== undefined ? attributeValue('distanceKm', a.distanceKm, t) : null].filter(Boolean).join(' · ');
  const fallback = <Photo name={HOUSING[kind].fallbackPhoto} sizes="188px" className="h-full w-full bg-gray-100" />;
  return (
    <li className={ITEM}>
      <Link
        to={`/marketplace/listing/${l.id}`}
        className={cn('group flex h-full flex-col overflow-hidden rounded-2xl bg-white shadow-card ring-1 ring-line transition duration-200 hover:-translate-y-0.5 hover:ring-primary/40 active:scale-[0.98]', focusRing)}
      >
        <span className="relative block aspect-[3/2] w-full overflow-hidden bg-gray-100">
          {l.image?.url ? (
            <SmartImage src={cldUrl(l.image.url, { w: 376, h: 250 })} alt="" width={376} height={250} className="h-full w-full" imgClassName="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]" fallback={fallback} />
          ) : (
            fallback
          )}
          {a.availability && availabilityTone[a.availability] && (
            <span className={cn('absolute left-1.5 top-1.5 rounded-md px-1.5 py-0.5 text-[10px] font-bold ring-1', availabilityTone[a.availability])}>
              {attributeValue('availability', a.availability, t)}
            </span>
          )}
          {type && <span className="absolute bottom-1.5 left-1.5 rounded-md bg-black/65 px-1.5 py-0.5 text-[10px] font-bold text-white">{t(`housing.row.types.${type}`)}</span>}
        </span>
        <span className="flex flex-1 flex-col gap-0.5 px-2.5 pb-2.5 pt-2">
          <span className="truncate text-[13.5px] font-bold leading-snug text-heading group-hover:text-primary-dark">{l.title}</span>
          <span className="truncate font-display text-[14.5px] font-bold leading-tight text-primary-dark">{priceLabel(l, t, i18n.language)}</span>
          {place && (
            <span className="flex min-w-0 items-center gap-1 text-[11.5px] text-meta">
              <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span className="truncate">{place}</span>
            </span>
          )}
          {l.owner?.name && (
            <span className="flex min-w-0 items-center gap-1 text-[11.5px] text-meta">
              <UserRound className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span className="truncate">{t('housing.row.owner', { name: l.owner.name })}</span>
            </span>
          )}
        </span>
      </Link>
    </li>
  );
}

/** The last card: owners list their hostel or house from here. */
function ListYourPlace() {
  const { t } = useTranslation();
  return (
    <li className={ITEM}>
      <Link
        to="/hostels-rents"
        className={cn('flex h-full flex-col items-center justify-center gap-1.5 rounded-2xl bg-primary-light/60 p-3 text-center ring-1 ring-primary/15 transition-colors hover:bg-primary-light', focusRing)}
      >
        <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-primary shadow-sm">
          <Plus className="h-[18px] w-[18px]" aria-hidden="true" />
        </span>
        <span className="text-[13px] font-bold leading-snug text-heading">{t('housing.row.ownerTitle')}</span>
        <span className="text-[11.5px] leading-snug text-meta">{t('housing.row.ownerBody')}</span>
      </Link>
    </li>
  );
}

/**
 * Home: "Hostels & Rentals". Real, admin-approved hostel and rental ads that still have room,
 * newest first, as a sideways row; See all opens the Hostels & Rentals screen.
 */
export function HousingRowSection() {
  const { t } = useTranslation();
  const q = useHousingRow();
  const items = q.data ?? [];
  const title = t('housing.row.title');
  return (
    <Section band="line" id="home-housing" title={title} subtitle={t('housing.row.subtitle')} to="/hostels-rents" className="pb-3">
      {q.isPending ? (
        <ul aria-label={title} aria-busy="true" className="no-scrollbar flex gap-3 overflow-hidden px-4 pb-1">
          {[0, 1, 2].map((i) => (
            <li key={i} className={cn(ITEM, 'overflow-hidden rounded-2xl bg-white shadow-card ring-1 ring-line')}>
              <Skeleton className="aspect-[3/2] w-full rounded-none" />
              <div className="flex flex-col gap-1.5 p-2.5">
                <Skeleton className="h-4 w-4/5" />
                <Skeleton className="h-4 w-1/3" />
                <Skeleton className="h-3 w-3/5" />
              </div>
            </li>
          ))}
        </ul>
      ) : q.isError ? (
        <div className="mx-4 flex items-center justify-between gap-3 rounded-2xl bg-surface-soft p-4 ring-1 ring-line" role="alert">
          <p className="text-[13.5px] text-meta">{t('housing.row.error')}</p>
          <button type="button" onClick={() => q.refetch()} aria-label={`${t('common.retry')} - ${title}`} className={cn('inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-full bg-white px-4 text-[13px] font-bold text-primary ring-1 ring-line hover:ring-primary/50', focusRing)}>
            <RotateCw className="h-4 w-4" aria-hidden="true" />
            {t('common.retry')}
          </button>
        </div>
      ) : items.length === 0 ? (
        <div className="mx-4 flex flex-col items-start gap-2 rounded-2xl bg-surface-soft p-4 ring-1 ring-line sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-[14px] font-bold text-heading">{t('housing.row.emptyTitle')}</p>
            <p className="text-[13px] text-meta">{t('housing.row.emptyBody')}</p>
          </div>
          <Link to="/hostels-rents" className={cn('inline-flex min-h-[40px] items-center gap-1 rounded-full bg-primary px-4 text-[13px] font-bold text-white hover:bg-primary-dark', focusRing)}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            {t('housing.row.listPlace')}
          </Link>
        </div>
      ) : (
        <ul aria-label={title} className="no-scrollbar flex snap-x snap-mandatory scroll-px-4 gap-2.5 overflow-x-auto scroll-smooth px-4 pb-1 sm:gap-3">
          {items.map((l) => (
            <HousingRowCard key={l.id} listing={l} />
          ))}
          <ListYourPlace />
        </ul>
      )}
    </Section>
  );
}
