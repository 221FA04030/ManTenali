import { forwardRef, useId } from 'react';
import { Check } from 'lucide-react';
import { cn } from '../../lib/cn.js';

/**
 * A real checkbox (keyboard, screen readers and react-hook-form's register() all work) drawn as
 * a rounded box with a tick. `label` may hold links; clicking them does not toggle the box.
 */
export const Checkbox = forwardRef(function Checkbox(
  { label, hint, error, className, id, ...rest },
  ref,
) {
  const autoId = useId();
  const boxId = id ?? autoId;
  const describedBy = error ? `${boxId}-error` : hint ? `${boxId}-hint` : undefined;
  return (
    <div className={cn('flex flex-col gap-1', className)}>
      <div className="flex items-start gap-3">
        <span className="relative mt-0.5 flex h-5 w-5 shrink-0">
          <input
            ref={ref}
            id={boxId}
            type="checkbox"
            aria-invalid={error ? true : undefined}
            aria-describedby={describedBy}
            className={cn(
              'peer h-5 w-5 cursor-pointer appearance-none rounded-md border bg-white transition-colors',
              'checked:border-primary checked:bg-primary',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 focus-visible:ring-offset-1',
              error ? 'border-red-500' : 'border-gray-300 hover:border-primary',
            )}
            {...rest}
          />
          <Check
            aria-hidden="true"
            strokeWidth={3}
            className="pointer-events-none absolute inset-0 m-auto h-3.5 w-3.5 scale-50 text-white opacity-0 transition-all duration-150 peer-checked:scale-100 peer-checked:opacity-100"
          />
        </span>
        <label
          htmlFor={boxId}
          className="cursor-pointer select-none text-[14px] leading-snug text-ink"
        >
          {label}
        </label>
      </div>
      {error ? (
        <p id={`${boxId}-error`} className="pl-8 text-[13px] text-red-600">
          {error}
        </p>
      ) : hint ? (
        <p id={`${boxId}-hint`} className="pl-8 text-[13px] text-meta">
          {hint}
        </p>
      ) : null}
    </div>
  );
});
