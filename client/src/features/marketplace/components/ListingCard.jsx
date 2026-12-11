import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Heart, MapPin, Star } from 'lucide-react';
import { SmartImage } from '../../../components/ui/SmartImage.jsx';
import { Photo } from '../../../components/ui/Photo.jsx';
import { Skeleton } from '../../../components/ui/Skeleton.jsx';
import { CardCorner, CardPhoto, CardTitle, listCard } from '../../../components/ui/FeatureList.jsx';
import { MARKET_PHOTO } from '../../../lib/photos.js';
import { useToast } from '../../../components/ui/Toast.jsx';
import { cldUrl } from '../../../lib/cloudinary.js';
import { formatRelative } from '../../../lib/format.js';
import { errorMessageKey } from '../../../lib/apiClient.js';
import { cn } from '../../../lib/cn.js';
import { useSaved } from '../../favorites/api.js';
import { useRequireLogin } from '../../engagement/ItemActions.jsx';
import { conditionGroup, findCategory, iconFor, priceLabel } from '../marketUtils.js';
import { ListingStatusBadge } from './ListingStatusBadge.jsx';
import { AdContactButtons } from './AdContactButtons.jsx';

/** Heart on a listing: save / unsave (signed in; visitors are sent to log in first). */
export function FavouriteButton({ listing, className, large = false }) {
  const { t } = useTranslation();
  const toast = useToast();
  const { saved, toggle, pending, ready } = useSaved('listing', listing.id);
  const requireLogin = useRequireLogin();
  const onClick = requireLogin(async () => {
    try {
      await toggle();
      toast.success(t(saved ? 'market.toasts.unsaved' : 'market.toasts.saved'));
    } catch (err) {
      toast.error(t('toasts.saveFailed'), { description: err.status === 409 ? err.message : t(errorMessageKey(err)) });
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
      aria-label={`${t(saved ? 'market.unsave' : 'market.save')} - ${listing.title}`}
      className={cn(
        'flex items-center justify-center rounded-full bg-white/95 text-heading shadow-sm ring-1 ring-black/5 transition-colors hover:text-red-600 disabled:opacity-60',
        large ? 'h-11 w-11' : 'h-9 w-9',
        className,
      )}
    >
      <Heart className={cn(large ? 'h-5 w-5' : 'h-[18px] w-[18px]', saved && 'fill-red-500 text-red-500')} aria-hidden="true" />
    </button>
  );
}

/**
 * Marketplace card: the seller's photo, a heart, the price (large), title, condition,
 * place and when posted. `categories` is the GET /marketplace/categories payload.
 * There is no "verified" mark: ManaVignan does not verify students yet.
 * `variant="olx"` (the OLX screen's grid): a wider photo, then price, title and the tags
 * (condition; Negotiable or Fixed), without the place and time line.
 */
export function ListingCard({ listing, categories, showStatus = false, to, showFavourite = true, variant }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const olx = variant === 'olx';
  const cat = findCategory(categories, listing.displayCategory ?? listing.category) ?? findCategory(categories, listing.category);
  const Icon = iconFor(cat);
  const condition = conditionGroup(listing.condition);
  // On the OLX grid a priced ad says whether the price is negotiable or fixed.
  const fixed = olx && !listing.negotiable && listing.price !== null && listing.price !== undefined && listing.price > 0;
  return (
    <article
      className={cn(
        'group relative flex h-full flex-col overflow-hidden bg-white ring-1 transition duration-200 hover:ring-primary/30',
        olx ? 'rounded-[18px] shadow-[0_2px_12px_rgba(23,32,51,0.07)] ring-black/[0.04] hover:shadow-[0_6px_18px_rgba(23,32,51,0.12)]' : 'rounded-card ring-line hover:shadow-lift',
      )}
    >
      <Link to={to ?? `/marketplace/listing/${listing.id}`} className="flex h-full flex-col focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary">
        <div className={cn('relative w-full overflow-hidden bg-gray-100', olx ? 'aspect-[8/5]' : 'aspect-[4/3]')}>
          {listing.image ? (
            <SmartImage
              src={cldUrl(listing.image.url, { w: 480, h: 360 })}
              alt={listing.title}
              width={480}
              height={360}
              className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
            />
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center gap-1 text-meta/60">
              <Icon className="h-9 w-9" strokeWidth={1.5} aria-hidden="true" />
              <span className="text-[11px] font-medium">{t('market.noPhotos')}</span>
            </div>
          )}
          {listing.featured && (
            <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-md bg-amber-400 px-1.5 py-0.5 text-[10.5px] font-bold uppercase tracking-wide text-amber-950 shadow-sm">
              <Star className="h-3 w-3 fill-current" aria-hidden="true" />
              {t('market.featured')}
            </span>
          )}
          {showStatus && listing.status !== 'active' ? (
            <ListingStatusBadge status={listing.status} className="absolute bottom-2 left-2" />
          ) : (
            listing.listingType &&
            listing.listingType !== 'sale' && (
              <span className="absolute bottom-2 left-2 rounded-md bg-black/65 px-1.5 py-0.5 text-[11px] font-semibold text-white">{t(`market.types.${listing.listingType}`)}</span>
            )
          )}
        </div>
        <div className="flex flex-1 flex-col gap-1 p-2.5 sm:p-3">
          <p className="font-display text-[18px] font-bold leading-tight text-heading sm:text-[19px]">{priceLabel(listing, t, lang)}</p>
          <h3 className="line-clamp-2 text-[13.5px] leading-snug text-heading">{listing.title}</h3>
          {(condition || listing.negotiable || fixed) && (
            <p className={cn('flex flex-wrap gap-1', olx && 'mt-auto gap-1.5 pt-1')}>
              {condition && (
                <span className={cn('rounded px-1.5 py-px text-[11px] font-semibold', olx && 'rounded-md px-2 py-0.5 text-[11.5px]', condition === 'used' ? 'bg-gray-100 text-gray-700' : 'bg-emerald-50 text-emerald-800')}>
                  {t(`market.conditionGroups.${condition}`)}
                </span>
              )}
              {listing.negotiable && (
                <span className={cn('rounded bg-primary-light px-1.5 py-px text-[11px] font-semibold text-primary-dark', olx && 'rounded-md px-2 py-0.5 text-[11.5px]')}>{t('market.negotiable')}</span>
              )}
              {fixed && <span className="rounded-md bg-gray-100 px-2 py-0.5 text-[11.5px] font-semibold text-gray-700">{t('market.fixed')}</span>}
            </p>
          )}
          {!olx && (
          <div className="mt-auto flex items-center justify-between gap-2 pt-1.5 text-[11.5px] text-meta">
            <span className="flex min-w-0 items-center gap-0.5">
              <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span className="truncate">{listing.location?.area}</span>
            </span>
            <time dateTime={listing.postedAt} className="shrink-0">
              {formatRelative(listing.postedAt, lang)}
            </time>
          </div>
          )}
        </div>
      </Link>
      {showFavourite && <FavouriteButton listing={listing} className={olx ? 'absolute right-2.5 top-2.5' : 'absolute right-2 top-2'} />}
    </article>
  );
}

/** Grid of cards: always 2 columns on phones (from 320 px), 3 on tablets, 4 on desktops. */
export function ListingGrid({ items, categories, showStatus = false, label, variant }) {
  return (
    <ul aria-label={label} className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3 lg:grid-cols-4">
      {items.map((l) => (
        <li key={l.id} className="min-w-0">
          <ListingCard listing={l} categories={categories} showStatus={showStatus} variant={variant} />
        </li>
      ))}
    </ul>
  );
}

/** A sideways row of cards. */
export function ListingRail({ items, categories, label }) {
  return (
    <ul aria-label={label} className="no-scrollbar -mx-4 flex snap-x gap-2.5 overflow-x-auto px-4 pb-1">
      {items.map((l) => (
        <li key={l.id} className="w-[42vw] max-w-[12.5rem] shrink-0 snap-start">
          <ListingCard listing={l} categories={categories} />
        </li>
      ))}
    </ul>
  );
}

/**
 * An ad as a list card (the Marketplace category and search pages, in the shared list style):
 * the seller's photo on the left (else the category's photo), price, title, condition and
 * negotiable, place and when posted; Call and WhatsApp (the seller's number, shown on request);
 * the heart at the top right. The whole card opens the ad. `fallbackPhoto` (optional) picks the
 * photo for an ad without one (e.g. a car for a car rental), instead of the category's.
 */
export function ListingListCard({ listing, categories, fallbackPhoto }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const cat = findCategory(categories, listing.displayCategory ?? listing.category) ?? findCategory(categories, listing.category);
  const Icon = iconFor(cat);
  const condition = conditionGroup(listing.condition);
  const catPhoto = fallbackPhoto?.(listing) ?? MARKET_PHOTO[cat?.key] ?? MARKET_PHOTO[listing.category];
  const fallback = catPhoto ? (
    <Photo name={catPhoto} sizes="140px" className="h-full w-full bg-gray-100" />
  ) : (
    <span className="flex h-full w-full items-center justify-center bg-primary-light text-primary">
      <Icon className="h-8 w-8" strokeWidth={1.6} aria-hidden="true" />
    </span>
  );
  const badge = listing.featured ? (
    <span className="absolute left-1.5 top-1.5 inline-flex items-center gap-0.5 rounded-md bg-amber-400 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-950 shadow-sm">
      <Star className="h-3 w-3 fill-current" aria-hidden="true" />
      {t('market.featured')}
    </span>
  ) : listing.listingType && listing.listingType !== 'sale' ? (
    <span className="absolute bottom-1.5 left-1.5 rounded-md bg-black/65 px-1.5 py-0.5 text-[11px] font-semibold text-white">{t(`market.types.${listing.listingType}`)}</span>
  ) : null;
  return (
    <article className={listCard}>
      <CardPhoto badge={badge}>
        {listing.image ? (
          <SmartImage src={cldUrl(listing.image.url, { w: 320, h: 460 })} alt={listing.title} width={320} height={460} className="h-full w-full" imgClassName="h-full w-full object-cover" fallback={fallback} />
        ) : (
          fallback
        )}
      </CardPhoto>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <CardTitle to={`/marketplace/listing/${listing.id}`}>{listing.title}</CardTitle>
        <p className="font-display text-[17px] font-bold leading-tight text-primary-dark">{priceLabel(listing, t, lang)}</p>
        {(condition || listing.negotiable) && (
          <p className="flex flex-wrap gap-1">
            {condition && (
              <span className={cn('rounded-md px-1.5 py-0.5 text-[11.5px] font-semibold', condition === 'used' ? 'bg-gray-100 text-gray-700' : 'bg-emerald-50 text-emerald-800')}>
                {t(`market.conditionGroups.${condition}`)}
              </span>
            )}
            {listing.negotiable && <span className="rounded-md bg-primary-light px-1.5 py-0.5 text-[11.5px] font-semibold text-primary-dark">{t('market.negotiable')}</span>}
          </p>
        )}
        <p className="flex min-w-0 items-center gap-1 text-[13px] text-meta">
          <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate">{listing.location?.area}</span>
          <span aria-hidden="true">·</span>
          <time dateTime={listing.postedAt} className="shrink-0">
            {formatRelative(listing.postedAt, lang)}
          </time>
        </p>
        <AdContactButtons listing={listing} />
      </div>
      <CardCorner>
        <FavouriteButton listing={listing} />
      </CardCorner>
    </article>
  );
}

/** The ads as list cards: one column on phones, two from tablets. */
export function ListingList({ items, categories, label, fallbackPhoto }) {
  return (
    <ul aria-label={label} className="grid gap-3.5 md:grid-cols-2 md:gap-4">
      {items.map((l) => (
        <li key={l.id} className="min-w-0">
          <ListingListCard listing={l} categories={categories} fallbackPhoto={fallbackPhoto} />
        </li>
      ))}
    </ul>
  );
}

export function ListingListSkeleton({ count = 4 }) {
  return (
    <div className="grid gap-3.5 md:grid-cols-2 md:gap-4" aria-busy="true">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className={listCard} aria-hidden="true">
          <Skeleton className="aspect-[7/10] w-[88px] shrink-0 rounded-xl min-[360px]:w-[100px] min-[400px]:w-[112px] sm:w-[140px]" />
          <div className="flex flex-1 flex-col gap-2 pt-1">
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="h-4 w-1/3" />
            <Skeleton className="h-3 w-1/2" />
            <Skeleton className="mt-auto h-10 w-full rounded-xl" />
          </div>
        </div>
      ))}
    </div>
  );
}
