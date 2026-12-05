import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { cn } from '../../lib/cn.js';

/**
 * The one chip style for inside pages (category tabs, filters, types): 36px
 * tall, 8px corners (not a pill), filled plum when selected, white with a light grey border
 * otherwise; hover, pressed and keyboard-focus states included.
 *
 * The outline is a real border (inside the box), not a ring or shadow: chips
 * sit in sideways-scrolling rows, and a scrolling box clips anything drawn
 * outside its children, which cut the top and bottom of ring outlines.
 */
export const chip = (active) =>
  cn(
    'inline-flex h-9 shrink-0 select-none items-center justify-center gap-1.5 whitespace-nowrap rounded-control border px-3.5 text-[13px] font-semibold leading-none transition-colors duration-150 active:scale-[0.97]',
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40',
    active
      ? 'border-primary bg-primary text-white hover:border-primary-dark hover:bg-primary-dark'
      : 'border-line bg-white text-heading hover:border-primary/40 hover:bg-primary-light/60',
  );

/**
 * A sideways-scrolling row of chips (a labelled group). The selected chip is
 * scrolled into view, so a choice made on another screen (e.g. "Shopping" from
 * Home) is never hidden off the edge.
 */
export function ChipRow({ label, children, className }) {
  const ref = useRef(null);
  useEffect(() => {
    const active = ref.current?.querySelector('[aria-pressed="true"]');
    active?.scrollIntoView?.({ block: 'nearest', inline: 'center' });
  });
  return (
    <div ref={ref} role="group" aria-label={label} className={cn('no-scrollbar -mx-4 flex items-center gap-1.5 overflow-x-auto px-4 py-1', className)}>
      {children}
    </div>
  );
}

/** A selected filter shown as a small removable chip ("Open now ×"). */
export function RemovableChip({ label, removeLabel, onRemove }) {
  return (
    <button
      type="button"
      onClick={onRemove}
      aria-label={removeLabel}
      className="inline-flex min-h-[36px] items-center gap-1 rounded-control bg-primary-light px-3 text-[13px] font-semibold text-primary-dark ring-1 ring-primary/20 transition-colors hover:bg-[#d6ecdc] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
    >
      {label}
      <X className="h-3.5 w-3.5" aria-hidden="true" />
    </button>
  );
}
