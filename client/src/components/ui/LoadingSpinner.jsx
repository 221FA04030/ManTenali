import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { Sprout } from 'lucide-react';
import { cn } from '../../lib/cn.js';

/**
 * The one loading indicator of Mana Tenali: a thin ring with a light-to-emerald
 * green arc that turns clockwise. Pure CSS rotation (transform only, see
 * `.mt-spinner` in styles/index.css), so many of them cost nothing on the main
 * thread. With "reduce motion" the arc stands still and the label still says
 * what is happening.
 *
 * Use it for active processing (buttons, uploads, background refresh, a whole
 * page that cannot show its layout yet). Keep skeletons for content that has a
 * known shape.
 *
 * size:   'sm' (18 px, buttons) | 'md' (32 px, sections) | 'lg' (52 px, pages)
 * tone:   'green' on light surfaces | 'light' on green or dark surfaces (buttons)
 * label:  announced to screen readers (and shown under md/lg when `showLabel`);
 *         decorative spinners (inside a button that already has aria-busy) pass `decorative`.
 */
const SIZES = { sm: 18, md: 32, lg: 52 };
const STROKE = { sm: 2.6, md: 2.4, lg: 2.2 };

const TONES = {
  green: { track: 'rgba(52, 211, 153, 0.18)', stops: ['#A7F3D0', '#34D399', '#059669'] },
  light: { track: 'rgba(255, 255, 255, 0.28)', stops: ['rgba(255,255,255,0.35)', '#D1FAE5', '#FFFFFF'] },
};

export function SpinnerIcon({ size = 'md', tone = 'green', className }) {
  const id = useId().replace(/:/g, '');
  const px = typeof size === 'number' ? size : SIZES[size] ?? SIZES.md;
  const sw = STROKE[size] ?? 2.4;
  const { track, stops } = TONES[tone] ?? TONES.green;
  const r = 12 - sw / 2 - 0.5;
  const circumference = 2 * Math.PI * r;
  return (
    <svg
      viewBox="0 0 24 24"
      width={px}
      height={px}
      className={cn('mt-spinner shrink-0', className)}
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id={`mtg${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={stops[0]} />
          <stop offset="55%" stopColor={stops[1]} />
          <stop offset="100%" stopColor={stops[2]} />
        </linearGradient>
      </defs>
      <circle cx="12" cy="12" r={r} fill="none" stroke={track} strokeWidth={sw} />
      <circle
        cx="12"
        cy="12"
        r={r}
        fill="none"
        stroke={`url(#mtg${id})`}
        strokeWidth={sw}
        strokeLinecap="round"
        strokeDasharray={`${circumference * 0.32} ${circumference}`}
        transform="rotate(-90 12 12)"
      />
    </svg>
  );
}

export function LoadingSpinner({ size = 'md', tone = 'green', label, showLabel = false, decorative = false, className }) {
  const { t } = useTranslation();
  const text = label ?? t('common.loading');
  if (decorative) return <SpinnerIcon size={size} tone={tone} className={className} />;
  return (
    <span role="status" aria-live="polite" className={cn('inline-flex flex-col items-center justify-center gap-2', className)}>
      <SpinnerIcon size={size} tone={tone} className={size === 'sm' ? undefined : 'mt-spinner-glow'} />
      {showLabel ? <span className="text-sm font-medium text-meta">{text}</span> : <span className="sr-only">{text}</span>}
    </span>
  );
}

/** A centred spinner that fills the content area (a page that has nothing to show yet). */
export function PageSpinner({ label, className }) {
  return (
    <div className={cn('flex min-h-[40vh] items-center justify-center p-6', className)} aria-busy="true">
      <LoadingSpinner size="lg" label={label} showLabel={Boolean(label)} />
    </div>
  );
}

/**
 * Full-screen loader: only for the app's own start-up or a genuinely blocking
 * moment (never for one section). Clean pale background, the brand, one spinner.
 */
export function FullScreenLoader({ label }) {
  const { t } = useTranslation();
  return (
    <div className="fixed inset-0 z-[70] flex flex-col items-center justify-center gap-5 bg-surface-soft" aria-busy="true">
      <p className="flex items-center gap-1.5 text-xl font-bold text-primary-dark">
        {t('app.name')}
        <Sprout className="h-5 w-5 text-primary" aria-hidden="true" />
      </p>
      <LoadingSpinner size="lg" label={label} showLabel={Boolean(label)} />
    </div>
  );
}
