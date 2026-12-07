import { useTranslation } from 'react-i18next';
import { cn } from '../../lib/cn.js';
import './GreenAppleLoader.css';

/**
 * The one loading indicator of ManaVignan: a slim ring in royal blue with a violet
 * tail, turning with a compositor-only transform (no JavaScript while it runs).
 * (The component keeps its old name so every caller stays unchanged.)
 *
 * Use it for active processing - submitting, uploading, a page that cannot show
 * its layout yet, start-up. Keep skeletons for content with a known shape.
 *
 * size:     'sm' (20 px, buttons) | 'md' (40 px, sections) | 'lg' (72 px, pages)
 *           | 'full' (104 px, start-up) | a number of pixels
 * message:  what is loading; announced to screen readers, shown when `showMessage`
 * decorative: no announcement (for example inside a button that has aria-busy)
 * onDark:   on a filled dark surface (the ring turns white)
 */
const SIZES = { sm: 20, md: 40, lg: 72, full: 104 };

export function AppleIcon({ size = 'sm', onDark = false, className }) {
  const px = typeof size === 'number' ? size : (SIZES[size] ?? SIZES.md);
  return (
    <span
      className={cn('ga', px <= 28 && 'ga-compact', onDark && 'ga-on-dark', className)}
      style={{ '--ga-size': `${px}px` }}
      aria-hidden="true"
      data-testid="green-apple"
    >
      <span className="ga-ring" />
    </span>
  );
}

export function GreenAppleLoader({ size = 'md', message, showMessage = false, decorative = false, onDark = false, className }) {
  const { t } = useTranslation();
  const text = message ?? t('common.loading');
  if (decorative) return <AppleIcon size={size} onDark={onDark} className={className} />;
  return (
    <span role="status" aria-live="polite" className={cn('inline-flex flex-col items-center justify-center gap-2', className)}>
      <AppleIcon size={size} onDark={onDark} />
      {showMessage ? <span className="text-sm font-medium text-meta">{text}</span> : <span className="sr-only">{text}</span>}
    </span>
  );
}

/** Fills the content area while a page has nothing to show yet. */
export function PageLoader({ message, className }) {
  return (
    <div className={cn('flex min-h-[40vh] items-center justify-center p-6', className)} aria-busy="true">
      <GreenAppleLoader size="lg" message={message} showMessage={Boolean(message)} />
    </div>
  );
}

/**
 * Full-screen loader: only for start-up or a genuinely blocking moment, never
 * for one section. Clean pale background, the brand, the apple.
 */
export function FullScreenLoader({ message }) {
  const { t } = useTranslation();
  return (
    <div className="fixed inset-0 z-[70] flex flex-col items-center justify-center gap-4 bg-surface-soft" aria-busy="true">
      <GreenAppleLoader size="full" message={message} showMessage={Boolean(message)} />
      <p className="flex items-center gap-1.5 text-lg font-bold text-primary-dark">
        {t('app.name')}
      </p>
    </div>
  );
}
