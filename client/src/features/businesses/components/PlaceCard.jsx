import { useTranslation } from 'react-i18next';
import { BadgeCheck, MapPin } from 'lucide-react';
import { SmartImage } from '../../../components/ui/SmartImage.jsx';
import { Skeleton } from '../../../components/ui/Skeleton.jsx';
import {
  ActionLabel,
  CallIcon,
  CardActions,
  CardCorner,
  CardPhoto,
  CardTitle,
  RatingChip,
  WhatsAppIcon,
  callBtn,
  listCard,
  whatsappBtn,
} from '../../../components/ui/FeatureList.jsx';
import { cldUrl } from '../../../lib/cloudinary.js';
import { telUrl, whatsappUrl } from '../../../lib/geo.js';
import { track } from '../../../lib/analytics.js';
import { cn } from '../../../lib/cn.js';
import { openStatus } from '../services.js';
import { SaveBusinessButton } from './SaveBusinessButton.jsx';

const statusTone = { open: 'text-emerald-700', closed: 'text-red-600', unknown: 'text-meta' };

/**
 * A business as a list card (Services, Food): its photo on the left (else `fallback`); name,
 * `children` (what it is, price...), place, a real rating, open status; Call and WhatsApp when it
 * gave a number; the heart at the top right. The card opens the business's page.
 */
export function PlaceCard({ business: b, fallback, photoAlt = '', badge, children }) {
  const { t, i18n } = useTranslation();
  const status = openStatus(b, t, i18n.language);
  const place = [b.area, b.addressLine].filter(Boolean)[0];
  const contact = (e) => {
    e.stopPropagation();
    track('contact_click', 'business', b.id);
  };
  return (
    <article className={listCard}>
      <CardPhoto badge={badge}>
        {b.photo?.url ? (
          <SmartImage src={cldUrl(b.photo.url, { w: 320, h: 460 })} alt={photoAlt} width={320} height={460} className="h-full w-full" imgClassName="h-full w-full object-cover" fallback={fallback} />
        ) : (
          fallback
        )}
      </CardPhoto>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <CardTitle to={`/businesses/${b.slug}`}>{b.name}</CardTitle>
        {place && (
          <p className="flex min-w-0 items-center gap-1 text-[13px] text-meta">
            <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">{place}</span>
          </p>
        )}
        {children}
        {(b.isVerified || b.ratingCount > 0) && (
          <p className="flex flex-wrap items-center gap-1.5 pt-0.5">
            <RatingChip avg={b.ratingAvg ?? 0} count={b.ratingCount} label={b.ratingCount > 0 ? t('food.ratingLabel', { rating: b.ratingAvg.toFixed(1), count: b.ratingCount }) : undefined} />
            {b.isVerified && (
              <span className="inline-flex items-center gap-0.5 text-[12px] font-semibold text-primary">
                <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />
                {t('svc.verified')}
              </span>
            )}
          </p>
        )}
        <p className={cn('pt-0.5 text-[13px] font-semibold', statusTone[status.tone])}>{status.text}</p>
        {(b.contact?.phone || b.contact?.whatsapp) && (
          <CardActions>
            {b.contact?.phone ? (
              <a href={telUrl(b.contact.phone)} onClick={contact} aria-label={`${t('business.call')} - ${b.name}`} className={callBtn}>
                <ActionLabel icon={CallIcon}>{t('business.call')}</ActionLabel>
              </a>
            ) : (
              <span className="hidden min-[360px]:block" />
            )}
            {b.contact?.whatsapp && (
              <a href={whatsappUrl(b.contact.whatsapp)} onClick={contact} target="_blank" rel="noopener noreferrer" aria-label={`${t('business.whatsapp')} - ${b.name}`} className={whatsappBtn}>
                <ActionLabel icon={WhatsAppIcon}>{t('business.whatsapp')}</ActionLabel>
              </a>
            )}
          </CardActions>
        )}
      </div>
      <CardCorner>
        <SaveBusinessButton business={b} />
      </CardCorner>
    </article>
  );
}

export function ProviderSkeleton() {
  return (
    <div className={listCard} aria-hidden="true">
      <Skeleton className="aspect-[7/10] w-[88px] shrink-0 rounded-xl min-[360px]:w-[100px] min-[400px]:w-[112px] sm:w-[140px]" />
      <div className="flex flex-1 flex-col gap-2 pt-1">
        <Skeleton className="h-4 w-3/4" />
        <Skeleton className="h-3 w-1/2" />
        <Skeleton className="h-3 w-2/5" />
        <Skeleton className="mt-auto h-10 w-full rounded-xl" />
      </div>
    </div>
  );
}
