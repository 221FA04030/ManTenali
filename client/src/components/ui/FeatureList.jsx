import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, LayoutGrid, MapPin, MessageCircle, Phone, Search, Star, X } from 'lucide-react';
import { usePageTitle } from '../../lib/usePageTitle.js';
import { cn } from '../../lib/cn.js';
import { Photo } from './Photo.jsx';
import { canGoBackInApp } from '../../lib/useGoBack.js';

/*
 * The feature list pages (Services, Food, Hostels & Rentals, Marketplace) share one look,
 * taken from the Home Repairs reference (DOCS/banners/page_refrence.jpeg): a pale page; round
 * white back and search buttons around a centred title; a row of round category photos; pill
 * filter chips; then white rounded cards with a soft shadow, a tall photo on the left, the
 * details on the right, Call and WhatsApp at the bottom, and a round heart at the top right.
 * Colours are the app's own (primary blue), not the reference's.
 */

export const focusRing = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2';

/** The pale page behind the white cards. */
export function FeaturePage({ children, className }) {
  return <div className={cn('min-h-dvh bg-surface-soft', className)}>{children}</div>;
}

const roundBtn = cn(
  'flex h-10 w-10 shrink-0 items-center min-[360px]:h-11 min-[360px]:w-11 justify-center rounded-full bg-white text-heading shadow-[0_2px_10px_rgba(23,32,51,0.10)] ring-1 ring-black/[0.03] transition-colors hover:bg-primary-light',
  focusRing,
);

/**
 * Back on the left, the title in the middle, search (and any `actions`) on the right as round
 * white buttons. `search` = { open, onToggle, openLabel, closeLabel }; `children` (the search
 * box when open) sits under the bar. `place` (the chosen area) shows under the title.
 */
export function FeatureListHeader({ title, place, backTo = '/', search, actions, children }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  usePageTitle(title);
  return (
    <header className="sticky top-0 z-30 bg-surface-soft/95 pt-[max(env(safe-area-inset-top),8px)] backdrop-blur supports-[backdrop-filter]:bg-surface-soft/85">
      <div className="page-wide flex min-h-[64px] items-center gap-2 px-4">
        <button type="button" onClick={() => (canGoBackInApp() ? navigate(-1) : navigate(backTo))} aria-label={t('nav.back')} className={roundBtn}>
          <ArrowLeft className="h-[22px] w-[22px]" strokeWidth={2.2} aria-hidden="true" />
        </button>
        <div className="min-w-0 flex-1 text-center">
          <h1 className="truncate font-display text-[20px] font-bold tracking-[-0.01em] text-heading">{title}</h1>
          {place && (
            <p className="flex items-center justify-center gap-1 truncate text-[12px] font-medium text-meta">
              <MapPin className="h-3 w-3 shrink-0 text-primary" aria-hidden="true" />
              <span className="truncate">{place}</span>
            </p>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-1.5 min-[360px]:gap-2">
          {actions}
          {search ? (
            <button type="button" onClick={search.onToggle} aria-expanded={search.open} aria-label={search.open ? search.closeLabel : search.openLabel} className={roundBtn}>
              {search.open ? <X className="h-[22px] w-[22px]" strokeWidth={2.2} aria-hidden="true" /> : <Search className="h-[22px] w-[22px]" strokeWidth={2.2} aria-hidden="true" />}
            </button>
          ) : (
            !actions && <span className="h-11 w-11" aria-hidden="true" />
          )}
        </div>
      </div>
      {children && <div className="page-wide px-4 pb-3">{children}</div>}
    </header>
  );
}

/** A round white header button that is a link (e.g. saved ads). */
export function HeaderLink({ to, label, icon: Icon }) {
  return (
    <Link to={to} aria-label={label} className={roundBtn}>
      <Icon className="h-[21px] w-[21px]" strokeWidth={2.1} aria-hidden="true" />
    </Link>
  );
}

/** The sideways row of round category photos. */
export function CircleRow({ label, children }) {
  return (
    <nav aria-label={label}>
      <ul className="no-scrollbar flex snap-x scroll-px-4 gap-1 overflow-x-auto px-3 pb-1 pt-1 sm:gap-2 sm:px-4">{children}</ul>
    </nav>
  );
}

/**
 * One round category: its photo (or the grid icon, for "All"), the name below in up to two
 * lines; the chosen one has a ring. A button (`onClick`) or a link (`to`).
 */
export function CircleTile({ label, photo, icon: Icon = LayoutGrid, active, onClick, to }) {
  const inner = (
    <>
      <span
        className={cn(
          'flex h-[68px] w-[68px] items-center justify-center rounded-full bg-white shadow-[0_2px_10px_rgba(23,32,51,0.10)] ring-2 ring-offset-[3px] ring-offset-surface-soft transition sm:h-[76px] sm:w-[76px]',
          active ? 'ring-primary' : 'ring-transparent group-hover:ring-primary/30',
        )}
      >
        {photo ? (
          <Photo name={photo} sizes="80px" className="h-full w-full rounded-full bg-gray-100" imgClassName="transition-transform duration-300 group-hover:scale-[1.06]" />
        ) : (
          <Icon className="h-8 w-8 text-heading" strokeWidth={2} aria-hidden="true" />
        )}
      </span>
      <span className={cn('line-clamp-2 w-full text-center text-[12px] font-semibold leading-tight', active ? 'text-primary-dark' : 'text-heading')}>{label}</span>
    </>
  );
  const cls = cn('group flex w-full flex-col items-center gap-2 rounded-xl px-0.5 py-1', focusRing);
  return (
    <li className="w-[84px] shrink-0 snap-start sm:w-[96px]">
      {to ? (
        <Link to={to} aria-current={active ? 'page' : undefined} className={cls}>
          {inner}
        </Link>
      ) : (
        <button type="button" onClick={onClick} aria-pressed={active} className={cls}>
          {inner}
        </button>
      )}
    </li>
  );
}

/** A pill filter chip: white with a soft edge; chosen = pale primary with a primary outline. */
export const pillChip = (active) =>
  cn(
    'inline-flex min-h-[36px] shrink-0 select-none items-center gap-1.5 whitespace-nowrap rounded-full px-4 text-[13.5px] font-semibold transition-colors',
    active
      ? 'bg-primary-light text-primary-dark ring-[1.5px] ring-inset ring-primary'
      : 'bg-white text-heading shadow-[0_1px_4px_rgba(23,32,51,0.08)] ring-1 ring-inset ring-line hover:ring-primary/50',
    focusRing,
  );

/** The sideways row of filter chips. */
export function ChipBar({ label, children, className }) {
  return (
    <div role="group" aria-label={label} className={cn('no-scrollbar flex items-center gap-2 overflow-x-auto px-4 py-1', className)}>
      {children}
    </div>
  );
}

/** The white list card (with the stretched link, the whole card opens the item). */
export const listCard = 'relative flex min-w-0 gap-3 rounded-[20px] bg-white p-3 shadow-[0_2px_14px_rgba(23,32,51,0.08)] ring-1 ring-black/[0.03] transition-shadow hover:shadow-[0_6px_20px_rgba(23,32,51,0.12)] sm:gap-4 sm:p-3.5';

/** The tall photo on the left of a card. */
export function CardPhoto({ children, badge }) {
  return (
    <div className="relative aspect-[7/10] w-[88px] shrink-0 self-stretch overflow-hidden rounded-xl bg-gray-100 min-[360px]:w-[100px] min-[400px]:w-[112px] sm:w-[140px]">
      {children}
      {badge}
    </div>
  );
}

/** The card's title: a link stretched over the card. */
export function CardTitle({ to, children }) {
  return (
    <h3 className="pr-10 text-[16px] font-bold leading-snug text-heading">
      <Link to={to} className="line-clamp-2 after:absolute after:inset-0 after:rounded-[20px] focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-primary">
        {children}
      </Link>
    </h3>
  );
}

/** The round heart (save) at the top right of a card. */
export function CardCorner({ children }) {
  return <span className="absolute right-3 top-3 z-10 [&>button]:h-9 [&>button]:w-9 [&>button]:bg-white [&>button]:shadow-[0_2px_8px_rgba(23,32,51,0.14)] [&>button]:ring-0">{children}</span>;
}

/** A real rating as a small amber chip ("★ 4.0"). Nothing when there are no reviews. */
export function RatingChip({ avg, count, label }) {
  if (!count) return null;
  return (
    <span className="inline-flex w-fit items-center gap-1 rounded-md bg-amber-50 px-1.5 py-0.5 text-[12px] font-bold text-amber-800 ring-1 ring-amber-200" aria-label={label}>
      <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" aria-hidden="true" />
      {avg.toFixed(1)}
      <span className="font-medium text-amber-700/80">({count})</span>
    </span>
  );
}

const actionBase = cn('inline-flex min-h-[42px] min-w-0 items-center justify-center gap-1 rounded-xl px-1.5 text-[13px] font-bold transition-colors disabled:opacity-70', focusRing);
/** Call: filled. */
export const callBtn = cn(actionBase, 'bg-primary text-white hover:bg-primary-dark');
/** WhatsApp: outlined. */
export const whatsappBtn = cn(actionBase, 'bg-white text-primary-dark ring-[1.5px] ring-inset ring-primary/70 hover:bg-primary-light');

/** The Call and WhatsApp pair at the bottom of a card (each a link or a button). */
export function CardActions({ children }) {
  return <div className="relative z-10 mt-auto grid grid-cols-1 gap-2 pt-2 min-[360px]:grid-cols-2">{children}</div>;
}

/** Icon + label for a card action; the icon hides on the narrowest phones. */
export function ActionLabel({ icon: Icon, children }) {
  return (
    <>
      <Icon className="hidden h-[15px] w-[15px] shrink-0 min-[360px]:block" aria-hidden="true" />
      <span className="truncate">{children}</span>
    </>
  );
}

export { MessageCircle as WhatsAppIcon, Phone as CallIcon };
