import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { BadgeCheck, Leaf, MapPin, MessageCircle, Phone, Star } from 'lucide-react';
import { Photo } from '../../../components/ui/Photo.jsx';
import { SmartImage } from '../../../components/ui/SmartImage.jsx';
import { Skeleton } from '../../../components/ui/Skeleton.jsx';
import { cldUrl } from '../../../lib/cloudinary.js';
import { formatINR } from '../../../lib/format.js';
import { telUrl, whatsappUrl } from '../../../lib/geo.js';
import { track } from '../../../lib/analytics.js';
import { cn } from '../../../lib/cn.js';
import { SaveBusinessButton } from '../../businesses/components/SaveBusinessButton.jsx';
import { openStatus } from '../../businesses/services.js';
import { FOOD_TYPES, typesOf } from '../food.js';

const focusRing = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2';
const statusTone = { open: 'text-emerald-700', closed: 'text-red-600', unknown: 'text-meta' };
const action = cn('inline-flex min-h-[40px] min-w-0 items-center justify-center gap-1.5 rounded-full px-2 text-[13px] font-bold transition-colors', focusRing);

/** "From ₹40" (lowest menu price), else the price range (₹ budget - ₹₹₹ premium), else nothing. */
export function priceText(b, t, lang) {
  if (b.food?.fromPrice !== null && b.food?.fromPrice !== undefined) return t('food.fromPrice', { price: formatINR(b.food.fromPrice, lang) });
  if (b.priceRange) return `${'₹'.repeat(b.priceRange)} · ${t(`food.price.${b.priceRange}`)}`;
  return null;
}

/**
 * A food listing: the place's own photo (else the photo of what it serves), name, verified and
 * real rating, what it serves, a line of its description, price, area and open status; Call and
 * WhatsApp when the place gave a number. The card opens the place's page (menu, hours, reviews).
 */
export function FoodCard({ business: b, type }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const serves = typesOf(b.food?.cuisines);
  const fallbackType = type ?? serves[0] ?? FOOD_TYPES[0];
  const status = openStatus(b, t, lang);
  const price = priceText(b, t, lang);
  const fallback = <Photo name={fallbackType.photo} alt="" sizes="160px" className="h-full w-full bg-gray-100" />;
  const contact = (e) => {
    e.stopPropagation();
    track('contact_click', 'business', b.id);
  };
  return (
    <article className="relative grid min-w-0 grid-cols-[6.75rem_minmax(0,1fr)] gap-x-3 gap-y-2.5 rounded-card bg-white p-3 shadow-card ring-1 ring-line transition-shadow hover:ring-primary/40 min-[400px]:grid-cols-[7.5rem_minmax(0,1fr)] sm:grid-cols-[9rem_minmax(0,1fr)] sm:grid-rows-[1fr_auto]">
      <div className="relative aspect-square w-full self-start overflow-hidden rounded-xl bg-gray-100 sm:row-span-2">
        {b.photo?.url ? (
          <SmartImage src={cldUrl(b.photo.url, { w: 320, h: 320 })} alt={b.name} width={320} height={320} className="h-full w-full" imgClassName="h-full w-full object-cover" fallback={fallback} />
        ) : (
          fallback
        )}
        {b.food?.isVegFriendly && (
          <span className="absolute bottom-1.5 left-1.5 inline-flex items-center gap-0.5 rounded-md bg-white/95 px-1.5 py-0.5 text-[10.5px] font-bold text-emerald-700 ring-1 ring-emerald-600/20">
            <Leaf className="h-3 w-3" aria-hidden="true" />
            {t('food.vegFriendly')}
          </span>
        )}
      </div>
      <div className="flex min-w-0 flex-col gap-1">
        <div className="flex items-start gap-1">
          <h3 className="min-w-0 flex-1 text-[15.5px] font-bold leading-snug text-heading">
            <Link to={`/businesses/${b.slug}`} className="line-clamp-2 after:absolute after:inset-0 after:rounded-card focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-primary">
              {b.name}
            </Link>
          </h3>
          <span className="relative z-10">
            <SaveBusinessButton business={b} />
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
              <span className="inline-flex items-center gap-0.5 font-semibold text-heading" aria-label={t('food.ratingLabel', { rating: b.ratingAvg.toFixed(1), count: b.ratingCount })}>
                <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" aria-hidden="true" />
                {b.ratingAvg.toFixed(1)}
                <span className="font-normal text-meta">({b.ratingCount})</span>
              </span>
            )}
          </p>
        )}
        {serves.length > 0 && <p className="truncate text-[12.5px] font-semibold text-primary-dark">{serves.map((x) => t(`food.types.${x.key}.name`)).join(' · ')}</p>}
        {b.food?.summary && <p className="line-clamp-2 text-[12.5px] leading-snug text-meta">{b.food.summary}</p>}
        {price && <p className="text-[13px] font-bold text-heading">{price}</p>}
        {b.area && (
          <p className="flex min-w-0 items-center gap-1 text-[12.5px] text-meta">
            <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">{b.area}</span>
          </p>
        )}
        <p className={cn('text-[12.5px] font-semibold', statusTone[status.tone])}>{status.text}</p>
      </div>
      {(b.contact?.phone || b.contact?.whatsapp) && (
        <div className="relative z-10 col-span-2 grid grid-cols-2 gap-2 self-end sm:col-span-1 sm:col-start-2">
          {b.contact?.phone ? (
            <a href={telUrl(b.contact.phone)} onClick={contact} aria-label={`${t('business.call')} - ${b.name}`} className={cn(action, 'bg-primary text-white hover:bg-primary-dark')}>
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
              className={cn(action, 'text-emerald-700 ring-1 ring-inset ring-emerald-600/60 hover:bg-emerald-50')}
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

export function FoodCardSkeleton() {
  return (
    <div className="flex gap-3 rounded-card bg-white p-3 ring-1 ring-line" aria-hidden="true">
      <Skeleton className="aspect-square w-[6.75rem] shrink-0 rounded-xl sm:w-36" />
      <div className="flex flex-1 flex-col gap-2 pt-1">
        <Skeleton className="h-4 w-3/4" />
        <Skeleton className="h-3 w-1/2" />
        <Skeleton className="h-3 w-full" />
        <Skeleton className="mt-auto h-9 w-full rounded-full" />
      </div>
    </div>
  );
}
