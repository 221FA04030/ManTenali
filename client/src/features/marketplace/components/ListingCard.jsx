import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Heart, MapPin, Star } from 'lucide-react';
import { SmartImage } from '../../../components/ui/SmartImage.jsx';
import { useToast } from '../../../components/ui/Toast.jsx';
import { cldUrl } from '../../../lib/cloudinary.js';
import { formatRelative } from '../../../lib/format.js';
import { errorMessageKey } from '../../../lib/apiClient.js';
import { cn } from '../../../lib/cn.js';
import { useSaved } from '../../favorites/api.js';
import { useRequireLogin } from '../../engagement/ItemActions.jsx';
import { findCategory, findSubcategory, iconFor, nameOf, priceLabel } from '../marketUtils.js';
import { ListingStatusBadge } from './ListingStatusBadge.jsx';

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
 * Marketplace card: photo, price, title, category, place, when posted, and a heart.
 * `categories` is the GET /marketplace/categories payload (names and icons).
 */
export function ListingCard({ listing, categories, showStatus = false, to, showFavourite = true }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const cat = findCategory(categories, listing.category);
  const sub = findSubcategory(categories, listing.category, listing.subcategory);
  const Icon = iconFor(cat);
  return (
    <article className="group relative flex h-full flex-col overflow-hidden rounded-card bg-white ring-1 ring-line transition duration-200 hover:-translate-y-0.5 hover:shadow-lift hover:ring-primary/40">
      <Link to={to ?? `/marketplace/listing/${listing.id}`} className="flex h-full flex-col focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
        <div className="relative aspect-[4/3] w-full overflow-hidden bg-gray-100">
          {listing.image ? (
            <SmartImage
              src={cldUrl(listing.image.url, { w: 480, h: 360 })}
              width={480}
              height={360}
              className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-meta/50">
              <Icon className="h-10 w-10" strokeWidth={1.5} aria-hidden="true" />
            </div>
          )}
          {listing.featured && (
            <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-full bg-accent px-2 py-0.5 text-[11px] font-bold text-white shadow-card">
              <Star className="h-3 w-3 fill-current" aria-hidden="true" />
              {t('market.featured')}
            </span>
          )}
          {showStatus && listing.status !== 'active' ? (
            <ListingStatusBadge status={listing.status} className="absolute bottom-2 left-2" />
          ) : (
            listing.listingType && (
              <span className="absolute bottom-2 left-2 rounded-md bg-black/60 px-1.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-white">
                {t(`market.types.${listing.listingType}`)}
              </span>
            )
          )}
        </div>
        <div className="flex flex-1 flex-col p-3">
          <p className="flex flex-wrap items-baseline gap-x-1.5 font-display text-[19px] font-bold leading-tight text-heading">
            {priceLabel(listing, t, lang)}
            {listing.negotiable && <span className="font-sans text-[11px] font-medium text-meta">{t('market.negotiable')}</span>}
          </p>
          <h3 className="mt-1 line-clamp-2 text-[14px] font-medium leading-snug text-heading">{listing.title}</h3>
          <p className="mt-0.5 truncate text-[12px] text-primary">{nameOf(sub, lang) || nameOf(cat, lang)}</p>
          <div className="mt-auto pt-2">
            <p className="mt-1 flex items-center gap-1 border-t border-line pt-2 text-[12px] text-meta">
              <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span className="truncate">{listing.location?.area}</span>
            </p>
            <time dateTime={listing.postedAt} className="block pl-4 text-[11.5px] text-meta">
              {formatRelative(listing.postedAt, lang)}
            </time>
          </div>
        </div>
      </Link>
      {showFavourite && <FavouriteButton listing={listing} className="absolute right-2 top-2" />}
    </article>
  );
}

/** Responsive grid of cards: 2 columns on phones, more on wider screens. */
export function ListingGrid({ items, categories, showStatus = false }) {
  return (
    <ul className="grid grid-cols-[repeat(auto-fill,minmax(8.75rem,1fr))] gap-3 sm:grid-cols-3 lg:grid-cols-4">
      {items.map((l) => (
        <li key={l.id} className="min-w-0">
          <ListingCard listing={l} categories={categories} showStatus={showStatus} />
        </li>
      ))}
    </ul>
  );
}

/** A sideways row of cards (Home sections). */
export function ListingRail({ items, categories, label }) {
  return (
    <ul aria-label={label} className="no-scrollbar -mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-1">
      {items.map((l) => (
        <li key={l.id} className="w-[44vw] max-w-[13rem] shrink-0 snap-start">
          <ListingCard listing={l} categories={categories} />
        </li>
      ))}
    </ul>
  );
}
