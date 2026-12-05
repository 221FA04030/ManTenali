import { Link } from 'react-router-dom';
import { ChevronRight, Plus } from 'lucide-react';
import { cn } from '../../lib/cn.js';

/**
 * The feature's own "contribute" link (List your property, Offer a service...):
 * one slim row under the results, never a large card, never repeated.
 */
export function FeatureCta({ to, title, body, className }) {
  return (
    <Link
      to={to}
      className={cn(
        'flex items-center gap-3 rounded-xl border border-line bg-surface-soft px-3 py-2.5 transition-colors hover:border-primary/40 hover:bg-primary-light/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
        className,
      )}
    >
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary text-white">
        <Plus className="h-4 w-4" aria-hidden="true" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-[14px] font-semibold leading-tight text-heading">{title}</span>
        {body && <span className="truncate text-[12px] leading-snug text-meta">{body}</span>}
      </span>
      <ChevronRight className="h-4 w-4 shrink-0 text-meta" aria-hidden="true" />
    </Link>
  );
}

/** "Primary" outlined small action used inside empty states. */
export function EmptyAction({ to, children }) {
  return (
    <Link
      to={to}
      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-control bg-primary px-4 text-[13px] font-semibold text-white hover:bg-primary-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
    >
      <Plus className="h-4 w-4" aria-hidden="true" />
      {children}
    </Link>
  );
}
