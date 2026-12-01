import { forwardRef } from 'react';
import { SpinnerIcon } from './LoadingSpinner.jsx';
import { cn } from '../../lib/cn.js';

const VARIANTS = {
  primary: 'bg-brand-700 text-white hover:bg-brand-800 active:bg-brand-900 shadow-sm',
  secondary: 'bg-white text-brand-800 ring-1 ring-brand-200 hover:bg-brand-50 active:bg-brand-100',
  soft: 'bg-brand-100 text-brand-800 hover:bg-brand-200',
  ghost: 'bg-transparent text-brand-800 hover:bg-brand-100',
  danger: 'bg-red-600 text-white hover:bg-red-700 active:bg-red-800',
};
/** Variants with a filled colour background: the spinner is drawn light on them. */
const ON_GREEN = new Set(['primary', 'danger']);

const SIZES = {
  sm: 'min-h-[36px] px-3 text-sm',
  md: 'min-h-tap px-4 text-[15px]',
  lg: 'min-h-[52px] px-6 text-base',
};

/**
 * The app's button. `loading` disables it (no double submits), sets aria-busy and
 * shows the green spinner over the label without changing the button's size;
 * `loadingText` (for example "Publishing...") is shown next to the spinner.
 */
export const Button = forwardRef(function Button(
  { variant = 'primary', size = 'md', loading = false, loadingText, fullWidth, className, children, disabled, type = 'button', ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cn(
        'relative inline-flex items-center justify-center gap-2 rounded-full font-semibold transition-colors',
        'disabled:cursor-not-allowed disabled:opacity-60',
        VARIANTS[variant],
        SIZES[size],
        fullWidth && 'w-full',
        className,
      )}
      {...rest}
    >
      {/* While loading, the label keeps its space (no jump) and the spinner sits on top of it. */}
      <span className={cn('inline-flex items-center justify-center gap-2', loading && 'invisible')}>{children}</span>
      {loading && (
        <span className="absolute inset-0 flex items-center justify-center gap-2 overflow-hidden px-3">
          <SpinnerIcon size="sm" tone={ON_GREEN.has(variant) ? 'light' : 'green'} />
          {loadingText && <span className="truncate">{loadingText}</span>}
        </span>
      )}
    </button>
  );
});
