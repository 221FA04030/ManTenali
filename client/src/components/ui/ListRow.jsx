import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { ComingSoonBadge } from './Badge.jsx';
import { IconBubble } from './IconBubble.jsx';
import { Photo } from './Photo.jsx';
import { cn } from '../../lib/cn.js';

const cardBase =
  'flex min-h-[72px] w-full items-center gap-3.5 rounded-card bg-white px-4 py-3 text-left shadow-card ring-1 ring-line';

/** A flat row inside a divided list (no box of its own). */
const flatBase = 'flex min-h-[76px] w-full items-center gap-3.5 py-3 text-left';

/**
 * Icon (or a photo) + title + one-line subtitle + chevron (Discover and Today
 * in Tenali rows). `flat` drops the card for use in a divided list.
 * Coming-soon rows are dimmed, badged and not focusable/tappable.
 */
export function ListRow({ icon, tone = 'green', title, subtitle, meta, to, href, onClick, comingSoon, iconSize = 'lg', round = true, photo, flat = false }) {
  const base = flat ? flatBase : cardBase;
  const inner = (
    <>
      {photo && !comingSoon ? (
        <Photo name={photo} sizes="128px" className="h-16 w-16 shrink-0 rounded-tile" />
      ) : (
        <IconBubble icon={icon} tone={comingSoon ? 'gray' : tone} size={iconSize} round={round} />
      )}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className={cn('leading-snug text-ink', flat ? 'font-display text-[18px] font-semibold group-hover:text-primary-dark' : 'text-[15px] font-bold sm:text-base')}>{title}</span>
        {subtitle && <span className="line-clamp-2 text-[13px] leading-snug text-ink-muted sm:text-sm">{subtitle}</span>}
        {meta && <span className="mt-0.5 text-xs text-ink-soft">{meta}</span>}
      </span>
      {comingSoon ? (
        <ComingSoonBadge />
      ) : (
        <ChevronRight className="h-5 w-5 shrink-0 text-meta" aria-hidden="true" />
      )}
    </>
  );

  if (comingSoon) {
    return (
      <div className={cn(base, 'opacity-60')} aria-disabled="true" data-coming-soon="true">
        {inner}
      </div>
    );
  }
  const interactive = cn(base, flat ? 'group' : 'transition-shadow hover:shadow-lift active:bg-brand-50');
  if (to) return <Link to={to} className={interactive}>{inner}</Link>;
  if (href)
    return (
      <a href={href} className={interactive} target="_blank" rel="noopener noreferrer">
        {inner}
      </a>
    );
  return (
    <button type="button" onClick={onClick} className={interactive}>
      {inner}
    </button>
  );
}
