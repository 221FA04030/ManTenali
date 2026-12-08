import { useTranslation } from 'react-i18next';
import { MapPin } from 'lucide-react';
import { Photo } from '../../../components/ui/Photo.jsx';
import { SmartImage } from '../../../components/ui/SmartImage.jsx';
import { CardCorner, CardPhoto, CardTitle, listCard } from '../../../components/ui/FeatureList.jsx';
import { cldUrl } from '../../../lib/cloudinary.js';
import { cn } from '../../../lib/cn.js';
import { FavouriteButton } from '../../marketplace/components/ListingCard.jsx';
import { AdContactButtons } from '../../marketplace/components/AdContactButtons.jsx';
import { attributeValue, priceLabel } from '../../marketplace/marketUtils.js';
import { AVAILABILITY_TONE } from '../housing.js';

/** The one-line summary a hostel or a rental shows on its card. */
function details(l, kind, t) {
  const a = l.attributes ?? {};
  const v = (k) => attributeValue(k, a[k], t);
  if (kind === 'hostels') {
    return [a.hostelFor && t(`housing.for.${a.hostelFor}`), a.sharing && v('sharing'), a.food && v('food'), a.ac && v('ac')].filter(Boolean);
  }
  return [a.bedrooms ? t('housing.bhk', { count: a.bedrooms }) : null, a.furnishing && v('furnishing')].filter(Boolean);
}

/**
 * A hostel or a rental, as a list card: photo (with room availability) on the left; name, monthly
 * fee or rent, place and distance, a one-line summary (boys / girls, sharing, food; or BHK and
 * furnishing); then Call and WhatsApp (the owner's number, shown on request). Facilities, deposit
 * and the owner are on the ad's page, which the whole card opens.
 */
export function HousingCard({ listing: l, kind, fallbackPhoto }) {
  const { t, i18n } = useTranslation();
  const a = l.attributes ?? {};
  const lines = details(l, kind, t);
  const place = [l.location?.area, a.distanceKm !== undefined ? attributeValue('distanceKm', a.distanceKm, t) : null].filter(Boolean).join(' · ');
  const fallback = <Photo name={fallbackPhoto} sizes="140px" className="h-full w-full bg-gray-100" />;
  const availability = a.availability && AVAILABILITY_TONE[a.availability] && (
    <span className={cn('absolute inset-x-1.5 bottom-1.5 rounded-md px-1 py-0.5 text-center text-[10.5px] font-bold leading-tight ring-1', AVAILABILITY_TONE[a.availability])}>
      {attributeValue('availability', a.availability, t)}
    </span>
  );
  return (
    <article className={listCard}>
      <CardPhoto badge={availability}>
        {l.image?.url ? (
          <SmartImage src={cldUrl(l.image.url, { w: 320, h: 460 })} alt="" width={320} height={460} className="h-full w-full" imgClassName="h-full w-full object-cover" fallback={fallback} />
        ) : (
          fallback
        )}
      </CardPhoto>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <CardTitle to={`/marketplace/listing/${l.id}`}>{l.title}</CardTitle>
        <p className="font-display text-[16px] font-bold leading-tight text-primary-dark">{priceLabel(l, t, i18n.language)}</p>
        {place && (
          <p className="flex min-w-0 items-center gap-1 text-[13px] text-meta">
            <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">{place}</span>
          </p>
        )}
        {lines.length > 0 && <p className="line-clamp-2 text-[12.5px] font-medium text-heading">{lines.join(' · ')}</p>}
        <AdContactButtons listing={l} askLabel={t('housing.contactOwner')} />
      </div>
      <CardCorner>
        <FavouriteButton listing={l} />
      </CardCorner>
    </article>
  );
}
