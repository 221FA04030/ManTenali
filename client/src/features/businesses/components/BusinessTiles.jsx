import { useState } from 'react';
import { Link } from 'react-router-dom';
import { BadgeCheck, Info, MoreVertical, Star } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { SampleBadge } from '../../../components/ui/Badge.jsx';
import { contactActions } from './ContactActions.jsx';
import { Modal } from '../../../components/ui/Modal.jsx';
import { PriceRange, useCuisineLabels } from '../../food/components/FoodBits.jsx';
import { categoryName } from '../../categories/api.js';
import { categoryIcon } from '../../../lib/categoryIcons.js';
import { cldUrl } from '../../../lib/cloudinary.js';
import { formatDistance } from '../../../lib/format.js';
import { track } from '../../../lib/analytics.js';
import { cn } from '../../../lib/cn.js';
import { AdminModerationMenu, WithModeration } from '../../moderation/components/AdminModerationMenu.jsx';

/**
 * A business photo at a fixed size and crop. Without a photo (or if it fails
 * to load) it shows the business's category icon on a light green tile, so the
 * layout never jumps and no stand-in picture is shown.
 */
export function BusinessPhoto({ business: b, size, className, round = false }) {
  const [failed, setFailed] = useState(false);
  const Icon = categoryIcon(b.subcategory?.icon ?? b.category?.icon);
  const shape = round ? 'rounded-full' : 'rounded-xl';
  if (b.photo?.url && !failed) {
    return (
      <img
        src={cldUrl(b.photo.url, { w: size * 2, h: size * 2 })}
        alt=""
        width={size}
        height={size}
        loading="lazy"
        decoding="async"
        onError={() => setFailed(true)}
        className={cn('shrink-0 bg-gray-100 object-cover', shape, className)}
      />
    );
  }
  return (
    <span aria-hidden="true" className={cn('flex shrink-0 items-center justify-center bg-gradient-to-br from-primary-light to-[#d3ebdb] text-primary', shape, className)}>
      <Icon className="h-[38%] w-[38%]" strokeWidth={1.8} />
    </span>
  );
}

/** "Category • cuisines" line used under business names. */
function useWhat(b) {
  const { i18n } = useTranslation();
  const cuisineLabels = useCuisineLabels();
  const what = categoryName(b.subcategory ?? b.category, i18n.language);
  return b.food?.cuisines?.length ? cuisineLabels(b.food.cuisines) : what;
}

/** Status line: open/closed, then rating, price and distance; only the parts that exist. */
function StatusLine({ business: b }) {
  const { t } = useTranslation();
  const parts = [];
  if (typeof b.isOpenNow === 'boolean')
    parts.push(
      <span key="o" className={cn('font-semibold', b.isOpenNow ? 'text-primary' : 'text-meta')}>
        {t(b.isOpenNow ? 'business.openNow' : 'business.closedNow')}
      </span>,
    );
  if (b.ratingCount > 0)
    parts.push(
      <span key="r" className="inline-flex items-center gap-0.5 font-semibold text-label">
        <Star className="h-3.5 w-3.5 fill-current text-label" aria-hidden="true" />
        {b.ratingAvg.toFixed(1)}
      </span>,
    );
  if (b.priceRange) parts.push(<PriceRange key="p" value={b.priceRange} />);
  if (b.distanceM !== undefined) parts.push(<span key="d">{formatDistance(b.distanceM)}</span>);
  if (b.food?.isVegFriendly)
    parts.push(
      <span key="v" className="inline-flex items-center gap-1 font-semibold text-primary">
        <span aria-hidden="true" className="flex h-3 w-3 items-center justify-center rounded-[2px] border border-primary">
          <span className="h-1.5 w-1.5 rounded-full bg-primary" />
        </span>
        {t('food.vegFriendly')}
      </span>,
    );
  if (b.isSeed) parts.push(<SampleBadge key="s" />);
  if (!parts.length) return null;
  return (
    <p className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[12.5px] text-meta">
      {parts.flatMap((p, i) => (i ? [<span key={`s${i}`} aria-hidden="true">•</span>, p] : [p]))}
    </p>
  );
}

/** Opens a contact action (call, WhatsApp, directions) and records it. */
function actionProps(b, a) {
  return {
    href: a.href,
    onClick: (e) => {
      e.stopPropagation();
      track('contact_click', 'business', b.id);
    },
    ...(a.external ? { target: '_blank', rel: 'noopener noreferrer' } : {}),
  };
}

/**
 * The one main action on a card (Call, else WhatsApp, else Directions: the
 * first the business supports) as a small pill, and a "more" button that opens
 * a sheet with the rest and a link to the full page. Nothing for actions the
 * data does not support.
 */
export function BusinessActions({ business: b, className }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const all = contactActions(b, t);
  const [primary, ...rest] = all;
  return (
    <div className={cn('flex shrink-0 items-center gap-1', className)}>
      {primary && (
        <a
          {...actionProps(b, primary)}
          aria-label={`${primary.label} - ${b.name}`}
          className="inline-flex h-9 items-center gap-1.5 rounded-full bg-primary-light px-3 text-[13px] font-semibold text-primary-dark transition-colors hover:bg-[#d9eedf] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <primary.icon className="h-4 w-4" aria-hidden="true" />
          {primary.label}
        </a>
      )}
      <button
        type="button"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen(true);
        }}
        aria-haspopup="dialog"
        aria-label={t('business.moreActionsFor', { name: b.name })}
        className="flex h-9 w-9 items-center justify-center rounded-full text-meta transition-colors hover:bg-surface-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        <MoreVertical className="h-5 w-5" aria-hidden="true" />
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title={b.name}>
        <ul className="flex flex-col gap-1" aria-label={t('business.moreActions')}>
          {rest.map((a) => (
            <li key={a.key}>
              <a
                {...actionProps(b, a)}
                aria-label={`${a.label} - ${b.name}`}
                className="flex min-h-[48px] items-center gap-3 rounded-xl px-3 text-[15px] font-semibold text-heading hover:bg-surface-soft"
              >
                <a.icon className="h-5 w-5 text-primary" aria-hidden="true" />
                {a.label}
              </a>
            </li>
          ))}
          <li>
            <Link to={`/businesses/${b.slug}`} onClick={() => setOpen(false)} className="flex min-h-[48px] items-center gap-3 rounded-xl px-3 text-[15px] font-semibold text-heading hover:bg-surface-soft">
              <Info className="h-5 w-5 text-primary" aria-hidden="true" />
              {t('business.viewDetails')}
            </Link>
          </li>
        </ul>
      </Modal>
    </div>
  );
}

/**
 * Compact business row: photo on the left; name, "type • area" and the
 * open / rating / distance line in the middle; the main contact action and a
 * "more" menu on the right. Admins also get the moderation menu.
 */
export function BusinessRow({ business: b, actions = true }) {
  const { t } = useTranslation();
  const what = useWhat(b);
  // With a distance shown, the area is left out (the distance says where it is).
  const where = [what, b.distanceM === undefined ? b.area : null].filter(Boolean).join(' • ');
  return (
    <article className="flex items-center gap-2 py-3">
      <Link to={`/businesses/${b.slug}`} className="group flex min-w-0 flex-1 items-center gap-3 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-4">
        <BusinessPhoto business={b} size={60} className="h-[60px] w-[60px]" />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <h3 className="line-clamp-1 text-[15px] font-bold leading-snug text-heading group-hover:text-primary-dark">
            {b.name}
            {b.isVerified && !b.isSeed && <BadgeCheck className="ml-1 inline h-4 w-4 align-[-3px] text-primary" aria-label={t('badge.verified')} />}
          </h3>
          {where && <p className="truncate text-[13px] text-meta">{where}</p>}
          <StatusLine business={b} />
        </div>
      </Link>
      {actions && <BusinessActions business={b} />}
      <AdminModerationMenu type="business" id={b.id} title={b.name} className="-mr-2" />
    </article>
  );
}

/**
 * Home's nearby business card for a sideways row: photo and name, type and
 * area, open status, and one main action. Opens the business page.
 */
export function BusinessRailCard({ business: b }) {
  const { t } = useTranslation();
  const what = useWhat(b);
  const [primary] = contactActions(b, t);
  return (
    <article className="flex h-full flex-col gap-2 rounded-2xl bg-white p-3 shadow-card ring-1 ring-line">
      <Link to={`/businesses/${b.slug}`} className="group flex min-w-0 items-center gap-2.5 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
        <BusinessPhoto business={b} size={48} className="h-12 w-12" />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="line-clamp-1 text-[14px] font-bold leading-snug text-heading group-hover:text-primary-dark">
            {b.name}
            {b.isVerified && !b.isSeed && <BadgeCheck className="ml-1 inline h-3.5 w-3.5 align-[-2px] text-primary" aria-label={t('badge.verified')} />}
          </span>
          {what && <span className="truncate text-[12.5px] text-meta">{what}</span>}
        </span>
      </Link>
      <span className="flex min-w-0 items-center gap-1.5 text-[12.5px] text-meta">
        {typeof b.isOpenNow === 'boolean' && (
          <span className={cn('shrink-0 font-semibold', b.isOpenNow ? 'text-primary' : 'text-meta')}>{t(b.isOpenNow ? 'business.openNow' : 'business.closedNow')}</span>
        )}
        {typeof b.isOpenNow === 'boolean' && (b.area || b.distanceM !== undefined) && <span aria-hidden="true">•</span>}
        <span className="truncate">{b.distanceM !== undefined ? formatDistance(b.distanceM) : b.area}</span>
      </span>
      {primary && (
        <a
          {...actionProps(b, primary)}
          aria-label={`${primary.label} - ${b.name}`}
          className="mt-auto inline-flex h-9 items-center justify-center gap-1.5 rounded-full bg-primary-light text-[13px] font-semibold text-primary-dark transition-colors hover:bg-[#d9eedf] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <primary.icon className="h-4 w-4" aria-hidden="true" />
          {primary.label}
        </a>
      )}
    </article>
  );
}

/** The reference's "Top Picks" tile: a square photo with the name and area under it. */
export function BusinessPickTile({ business: b }) {
  return (
    <WithModeration type="business" id={b.id} title={b.name} className="w-[112px]">
    <Link to={`/businesses/${b.slug}`} className="group flex w-[112px] flex-col gap-1.5 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2">
      <BusinessPhoto business={b} size={112} className="h-[112px] w-[112px] shadow-sm transition-transform group-hover:scale-[1.02]" />
      <span className="line-clamp-2 text-[13px] font-semibold leading-tight text-heading">{b.name}</span>
      {b.area && <span className="-mt-1 truncate text-[12px] text-meta">{b.area}</span>}
    </Link>
    </WithModeration>
  );
}

/** The reference's "Popular Brands" tile: a round photo with the name under it. */
export function BusinessRoundTile({ business: b }) {
  const what = useWhat(b);
  return (
    <WithModeration type="business" id={b.id} title={b.name} className="w-[84px]">
    <Link to={`/businesses/${b.slug}`} className="group flex w-[84px] flex-col items-center gap-1.5 rounded-xl text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2">
      <BusinessPhoto business={b} size={76} round className="h-[76px] w-[76px] ring-2 ring-white shadow-md transition-transform group-hover:scale-[1.04]" />
      <span className="line-clamp-2 text-[13px] font-semibold leading-tight text-heading">{b.name}</span>
      {what && <span className="-mt-1 line-clamp-1 text-[11px] text-meta">{what}</span>}
    </Link>
    </WithModeration>
  );
}
