import { forwardRef } from 'react';
import { AppleIcon } from './GreenAppleLoader.jsx';
import { cn } from '../../lib/cn.js';

const VARIANTS = {
  primary: 'bg-primary text-white hover:bg-brand-800 active:bg-primary-dark',
  secondary: 'bg-white text-heading ring-1 ring-inset ring-line hover:ring-primary/40 hover:bg-surface-soft active:bg-brand-100',
  soft: 'bg-primary-light text-primary-dark hover:bg-brand-200',
  ghost: 'bg-transparent text-primary-dark hover:bg-primary-light',
  danger: 'bg-red-600 text-white hover:bg-red-700 active:bg-red-800',
};
/** Variants with a filled colour background: the apple gets a soft white disc behind it. */
const ON_GREEN = new Set(['primary', 'danger']);

const SIZES = {
  sm: 'min-h-[36px] px-3 text-sm',
  md: 'min-h-tap px-4 text-[15px]',
  lg: 'min-h-[52px] px-6 text-base',
};

/**
 * The app's button. `loading` disables it (no double submits), sets aria-busy and
 * shows the turning green apple over the label without changing the button's size;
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
        'relative inline-flex items-center justify-center gap-2 rounded-input font-semibold transition-[background-color,box-shadow,transform] duration-150 active:scale-[0.98]',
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
          <AppleIcon size="sm" onDark={ON_GREEN.has(variant)} />
          {loadingText && <span className="truncate">{loadingText}</span>}
        </span>
      )}
    </button>
  );
});
