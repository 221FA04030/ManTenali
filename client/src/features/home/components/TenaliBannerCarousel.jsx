import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '../../../lib/cn.js';
import vaikuntapuram from '../../../assets/banners/vaikuntapuram.webp';
import vaikuntapuram480 from '../../../assets/banners/vaikuntapuram-480.webp';
import vaikuntapuram800 from '../../../assets/banners/vaikuntapuram-800.webp';
import railwayStation from '../../../assets/banners/tenali-railway-station.webp';
import railwayStation480 from '../../../assets/banners/tenali-railway-station-480.webp';
import railwayStation800 from '../../../assets/banners/tenali-railway-station-800.webp';
import vinayakaStatue from '../../../assets/banners/vinayaka-statue.webp';
import vinayakaStatue480 from '../../../assets/banners/vinayaka-statue-480.webp';
import vinayakaStatue800 from '../../../assets/banners/vinayaka-statue-800.webp';

/**
 * The three Tenali banners (DOCS/banners), in this order, as 2:1 WebP in three
 * widths: 480 px (about 28 KB), 800 px (about 67 KB) and 1200 px (about 130 KB).
 * The browser picks the smallest that is sharp on the screen (`sizes` matches
 * the banner's layout width: the screen minus 2rem, at most 48rem).
 */
const BANNERS = [
  { key: 'vaikuntapuram', src: vaikuntapuram, srcSet: `${vaikuntapuram480} 480w, ${vaikuntapuram800} 800w, ${vaikuntapuram} 1200w` },
  { key: 'railwayStation', src: railwayStation, srcSet: `${railwayStation480} 480w, ${railwayStation800} 800w, ${railwayStation} 1200w` },
  { key: 'vinayakaStatue', src: vinayakaStatue, srcSet: `${vinayakaStatue480} 480w, ${vinayakaStatue800} 800w, ${vinayakaStatue} 1200w` },
];
const SIZES = '(min-width: 50rem) 48rem, calc(100vw - 2rem)';
const COUNT = BANNERS.length;
const AUTO_MS = 3000;
const SLIDE_MS = 600;
/** A swipe longer than this share of the width moves to the next banner. */
const SWIPE_SHARE = 0.18;

const prefersReducedMotion = () =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Banner carousel at the top of Home: slides to the next banner every 3 s and
 * loops seamlessly (a copy of the last banner sits before the first and of the
 * first after the last, so 3 → 1 keeps sliding forward instead of jumping
 * back). Swipe left or right; the dots show and choose the banner. It pauses
 * while touched, dragged, hovered or focused and when the tab is hidden, then
 * carries on. People who prefer reduced motion get no automatic sliding.
 */
export function TenaliBannerCarousel() {
  const { t } = useTranslation();
  const frame = useRef(null);
  // Track position: 0 = copy of the last banner, 1..COUNT = banners, COUNT + 1 = copy of the first.
  const [pos, setPos] = useState(1);
  const [animate, setAnimate] = useState(true);
  const [dragPx, setDragPx] = useState(0);
  const [holding, setHolding] = useState(false);
  const drag = useRef(null);
  // The other banners download only after the first one has arrived, so on a
  // slow connection the first (the largest thing on screen) gets all the bandwidth.
  const [restReady, setRestReady] = useState(false);
  // ...and only once the browser is idle (at most 1.2 s later), so they don't compete
  // with the rest of Home's first render. The first automatic slide is at 3 s.
  const loadRest = useCallback(() => {
    if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(() => setRestReady(true), { timeout: 1200 });
    else setTimeout(() => setRestReady(true), 600);
  }, []);
  const active = (pos - 1 + COUNT) % COUNT;
  const onCopy = pos === 0 || pos === COUNT + 1;

  const go = useCallback((next) => {
    setAnimate(!prefersReducedMotion());
    setPos((p) => (p === 0 || p === COUNT + 1 ? p : Math.max(0, Math.min(COUNT + 1, next(p)))));
  }, []);

  // Once a slide onto a copy ends, swap to the real banner without animating.
  const settle = useCallback(() => {
    setPos((p) => {
      if (p !== 0 && p !== COUNT + 1) return p;
      setAnimate(false);
      return p === 0 ? COUNT : 1;
    });
  }, []);
  // Without animation there is no transitionend, so settle straight away.
  useEffect(() => {
    if (onCopy && !animate) settle();
  }, [onCopy, animate, settle]);
  // Turn the animation back on after the silent swap has been painted.
  useEffect(() => {
    if (animate || onCopy || prefersReducedMotion()) return undefined;
    let inner;
    const outer = requestAnimationFrame(() => {
      inner = requestAnimationFrame(() => setAnimate(true));
    });
    return () => {
      cancelAnimationFrame(outer);
      cancelAnimationFrame(inner);
    };
  }, [animate, onCopy]);

  // Auto-advance every 3 s; the timer starts again after every move or interaction.
  useEffect(() => {
    if (holding || prefersReducedMotion()) return undefined;
    const id = setTimeout(() => {
      if (document.visibilityState === 'visible') go((p) => p + 1);
    }, AUTO_MS);
    return () => clearTimeout(id);
  }, [active, holding, go]);

  const onPointerDown = (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, horizontal: null };
    setHolding(true);
  };
  const onPointerMove = (e) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (d.horizontal === null && Math.abs(dx) + Math.abs(dy) > 6) {
      d.horizontal = Math.abs(dx) > Math.abs(dy);
      if (d.horizontal) e.currentTarget.setPointerCapture?.(e.pointerId);
    }
    if (d.horizontal) setDragPx(dx);
  };
  const endDrag = (e) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    const width = frame.current?.offsetWidth || 1;
    const dx = d.horizontal ? e.clientX - d.x : 0;
    setDragPx(0);
    if (Math.abs(dx) > width * SWIPE_SHARE) go((p) => p + (dx < 0 ? 1 : -1));
    else setAnimate(!prefersReducedMotion());
    if (e.pointerType !== 'mouse') setHolding(false);
  };

  return (
    <section
      aria-roledescription="carousel"
      aria-label={t('home.tenaliBanners.label')}
      className="relative mx-auto mt-4 w-[calc(100%-2rem)] max-w-[48rem]"
      onPointerEnter={(e) => e.pointerType === 'mouse' && setHolding(true)}
      onPointerLeave={(e) => e.pointerType === 'mouse' && setHolding(false)}
      onFocus={() => setHolding(true)}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setHolding(false)}
    >
      <div
        ref={frame}
        className="aspect-[2/1] w-full touch-pan-y select-none overflow-hidden rounded-hero bg-primary-light shadow-card ring-1 ring-line"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
      >
        <ul
          className="flex h-full"
          style={{
            transform: `translate3d(calc(${-pos * 100}% + ${dragPx}px), 0, 0)`,
            transition: animate && !dragPx ? `transform ${SLIDE_MS}ms cubic-bezier(0.25, 0.8, 0.25, 1)` : 'none',
          }}
          onTransitionEnd={(e) => e.target === e.currentTarget && settle()}
        >
          {[BANNERS[COUNT - 1], ...BANNERS, BANNERS[0]].map((b, i) => {
            const copy = i === 0 || i === COUNT + 1;
            return (
              <li
                key={copy ? `copy-${i}` : b.key}
                aria-hidden={copy || i !== pos ? 'true' : undefined}
                aria-roledescription={copy ? undefined : 'slide'}
                aria-label={copy ? undefined : t('home.slideOf', { n: i, total: COUNT })}
                className="h-full w-full shrink-0"
              >
                <img
                  src={i === 1 || i === COUNT + 1 || restReady ? b.src : undefined}
                  srcSet={i === 1 || i === COUNT + 1 || restReady ? b.srcSet : undefined}
                  sizes={SIZES}
                  onLoad={i === 1 ? loadRest : undefined}
                  onError={i === 1 ? loadRest : undefined}
                  alt={copy ? '' : t(`home.tenaliBanners.${b.key}`)}
                  width={1200}
                  height={600}
                  loading={i === 1 ? 'eager' : 'lazy'}
                  fetchPriority={i === 1 ? 'high' : 'low'}
                  decoding="async"
                  draggable={false}
                  className="h-full w-full object-cover"
                />
              </li>
            );
          })}
        </ul>
      </div>
      <div className="mt-1.5 flex justify-center" role="group" aria-label={t('home.slidesLabel')}>
        {BANNERS.map((b, i) => (
          <button
            key={`dot-${b.key}`}
            type="button"
            onClick={() => go(() => i + 1)}
            aria-label={t('home.showSlide', { n: i + 1, total: COUNT })}
            aria-current={i === active ? 'true' : undefined}
            className="flex h-6 w-5 items-center justify-center"
          >
            <span
              aria-hidden="true"
              // Width change drawn with transform (compositor only, no layout on every slide).
              className={cn(
                'h-2 w-5 rounded-full transition-[transform,background-color] duration-300',
                i === active ? 'bg-primary' : 'scale-x-[0.4] bg-primary/30',
              )}
            />
          </button>
        ))}
      </div>
    </section>
  );
}
