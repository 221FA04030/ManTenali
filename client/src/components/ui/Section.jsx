import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '../../lib/cn.js';

/** "View All ›": the one see-all link style on Home (green text, small arrow). */
export function ViewAllLink({ to, label, title, className }) {
  const { t } = useTranslation();
  const text = label ?? t('common.viewAll');
  return (
    <Link
      to={to}
      aria-label={title ? `${text} - ${title}` : undefined}
      className={cn(
        'group -mr-2 inline-flex min-h-tap shrink-0 items-center gap-0.5 rounded-full px-2 text-[13px] font-semibold text-primary transition-colors hover:text-primary-dark',
        className,
      )}
    >
      {text}
      <ChevronRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" strokeWidth={2.25} />
    </Link>
  );
}

/**
 * A Home section: title (semibold, 19px) with an optional grey subtitle, and
 * "View All ›" on the right. `band="line"` draws a thin divider above it.
 */
export function Section({ id, title, subtitle, to, seeAllLabel, band = true, children, className }) {
  return (
    <section aria-labelledby={id} className={cn(band === 'line' ? 'border-t border-line' : band && 'border-t-8 border-gray-100', 'pb-4 pt-5', className)}>
      <div className="mb-3 flex items-start justify-between gap-3 px-4">
        <div className="min-w-0">
          <h2 id={id} className="font-display text-[21px] font-semibold leading-tight tracking-[-0.01em] text-heading">
            {title}
          </h2>
          {subtitle && <p className="mt-0.5 text-[13px] leading-snug text-meta">{subtitle}</p>}
        </div>
        {to && <ViewAllLink to={to} label={seeAllLabel} title={title} />}
      </div>
      {children}
    </section>
  );
}

/** A sideways-scrolling list (the reference's "Top Picks" / "Popular Brands" rows). */
export function Rail({ label, children, className }) {
  return (
    <ul aria-label={label} className={cn('no-scrollbar flex snap-x gap-4 overflow-x-auto px-4 pb-1', className)}>
      {children}
    </ul>
  );
}
