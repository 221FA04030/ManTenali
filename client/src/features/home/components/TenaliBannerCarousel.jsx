import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { cn } from '../../../lib/cn.js';
import { CAMPUS_SCENES, photo } from '../../../lib/photos.js';
import { Skeleton } from '../../../components/ui/Skeleton.jsx';
import { ViewAllLink } from '../../../components/ui/Section.jsx';

const SIZES = '(min-width: 58rem) 54rem, calc(100vw - 2rem)';
const AUTO_MS = 3000;
const SLIDE_MS = 600;
/** A swipe longer than this share of the width moves to the next slide. */
const SWIPE_SHARE = 0.18;

const prefersReducedMotion = () =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Where each campus banner leads (the section of the app it stands for). */
const SCENE_LINKS = {
  'campus-main': '/community',
  'campus-academics': '/news',
  'campus-library': '/news?type=announcement',
  'campus-innovation': '/news?type=opportunity',
  'campus-culture': '/events',
  'campus-sports': '/events',
};

/**
 * The campus showcase: one banner per part of ManaVignan, each leading to it. A banner shows
 * a genuine, licence-checked Vignan photograph when there is one (credits.json `file`), otherwise the
 * abstract campus art; a photograph's author is credited, the art is not.
 */
export function usePlaceSlides() {
  const { t } = useTranslation();
  return CAMPUS_SCENES.map((key) => ({ key, ...photo(key) }))
    .filter((b) => b.src)
    .map((b) => ({
      key: b.key,
      to: SCENE_LINKS[b.key],
      src: b.src,
      srcSet: b.srcSet,
      alt: b.isArt ? '' : t(`home.sceneAlt.${b.key}`),
      title: t(`home.scenes.${b.key}`),
      note: b.isArt
        ? t(`home.sceneNotes.${b.key}`)
        : t('home.photoNote', { caption: t(`home.sceneAlt.${b.key}`), name: b.credit?.author ?? '', licence: b.credit?.licence ?? '' }),
    }));
}

/**
 * What a slide shows when it has no photograph of its own: its date, set large
 * (an event poster), over a campus banner (`poster.backdrop`) darkened so
 * the date stays readable. Brand green is only the fallback.
 */
function Poster({ poster }) {
  return (
    <span aria-hidden="true" className="relative isolate flex h-full w-full items-start justify-between bg-primary-dark px-4 pt-4 text-white md:px-8 md:pt-8">
      {poster.backdrop && (
        <>
          <img src={poster.backdrop.src} srcSet={poster.backdrop.srcSet} sizes={SIZES} alt="" draggable={false} className="absolute inset-0 -z-10 h-full w-full object-cover" />
          <span className="absolute inset-0 -z-10 bg-black/50" />
        </>
      )}
      <span className="flex items-baseline gap-2">
        <span className="font-display text-[44px] font-bold leading-none tracking-[-0.03em] md:text-[104px]">{poster.day}</span>
        <span className="flex flex-col leading-tight">
          <span className="text-[13px] font-semibold text-copper md:text-[22px]">{poster.month}</span>
          <span className="text-[12px] text-white/60 md:text-[16px]">{poster.weekday}</span>
        </span>
      </span>
      {poster.tag && <span className="max-w-[45%] truncate pt-1 text-right text-[12px] text-white/55">{poster.tag}</span>}
    </span>
  );
}

/**
 * Home's showcase: one carousel for whatever Tenali has to show - upcoming
 * events when there are some, otherwise its places. Same size, position,
 * timing and gestures either way; only the slides and the heading change.
 *
 * It slides to the next slide every 3 s and loops seamlessly (a copy of the
 * last slide sits before the first and of the first after the last, so 3 -> 1
 * keeps sliding forward). Swipe left or right; the dots show and choose the
 * slide. It pauses while touched, dragged, hovered or focused and when the tab
 * is hidden. People who prefer reduced motion get no automatic sliding.
 *
 * slide: { key, src?, srcSet?, alt, title, meta?, note?, to?, poster? }
 */
export function TenaliShowcase({ slides, id, title, link }) {
  const { t } = useTranslation();
  const COUNT = slides.length;
  const frame = useRef(null);
  // Track position: 0 = copy of the last slide, 1..COUNT = slides, COUNT + 1 = copy of the first.
  const [pos, setPos] = useState(1);
  const [animate, setAnimate] = useState(true);
  const [dragPx, setDragPx] = useState(0);
  const [holding, setHolding] = useState(false);
  const drag = useRef(null);
  // A swipe that ends over a slide's link must not open it.
  const swiped = useRef(false);
  // The other photos download only after the first one has arrived (and the
  // browser is idle), so on a slow connection the first gets all the bandwidth.
  const [restReady, setRestReady] = useState(false);
  const loadRest = useCallback(() => {
    if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(() => setRestReady(true), { timeout: 1200 });
    else setTimeout(() => setRestReady(true), 600);
  }, []);
  const active = (pos - 1 + COUNT) % COUNT;
  const onCopy = pos === 0 || pos === COUNT + 1;

  const go = useCallback(
    (next) => {
      setAnimate(!prefersReducedMotion());
      setPos((p) => (p === 0 || p === COUNT + 1 ? p : Math.max(0, Math.min(COUNT + 1, next(p)))));
    },
    [COUNT],
  );

  // Once a slide onto a copy ends, swap to the real slide without animating.
  const settle = useCallback(() => {
    setPos((p) => {
      if (p !== 0 && p !== COUNT + 1) return p;
      setAnimate(false);
      return p === 0 ? COUNT : 1;
    });
  }, [COUNT]);
  useEffect(() => {
    if (onCopy && !animate) settle();
  }, [onCopy, animate, settle]);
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
    if (COUNT < 2 || holding || prefersReducedMotion()) return undefined;
    const tid = setTimeout(() => {
      if (document.visibilityState === 'visible') go((p) => p + 1);
    }, AUTO_MS);
    return () => clearTimeout(tid);
  }, [active, holding, go, COUNT]);

  const onPointerDown = (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, horizontal: null };
    swiped.current = false;
    setHolding(true);
  };
  const onPointerMove = (e) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId || COUNT < 2) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (d.horizontal === null && Math.abs(dx) + Math.abs(dy) > 6) {
      d.horizontal = Math.abs(dx) > Math.abs(dy);
      if (d.horizontal) {
        swiped.current = true;
        e.currentTarget.setPointerCapture?.(e.pointerId);
      }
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

  const track = COUNT > 1 ? [slides[COUNT - 1], ...slides, slides[0]] : slides;
  const trackPos = COUNT > 1 ? pos : 0;

  return (
    <section
      aria-labelledby={id}
      aria-roledescription="carousel"
      className="relative mx-auto mt-5 w-[calc(100%-2rem)]"
      onPointerEnter={(e) => e.pointerType === 'mouse' && setHolding(true)}
      onPointerLeave={(e) => e.pointerType === 'mouse' && setHolding(false)}
      onFocus={() => setHolding(true)}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setHolding(false)}
    >
      <div className="mb-2.5 flex min-h-tap items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 id={id} className="font-display text-[20px] font-bold leading-tight tracking-[-0.02em] text-heading">
            {title}
          </h2>
        </div>
        {link && (
          <ViewAllLink to={link.to} label={link.label} title={title} />
        )}
      </div>
      <div
        ref={frame}
        className="aspect-[16/9] w-full touch-pan-y select-none overflow-hidden rounded-hero bg-primary-dark md:aspect-[12/5]"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onClickCapture={(e) => {
          if (swiped.current) {
            e.preventDefault();
            e.stopPropagation();
            swiped.current = false;
          }
        }}
      >
        <ul
          className="flex h-full"
          style={{
            transform: `translate3d(calc(${-trackPos * 100}% + ${dragPx}px), 0, 0)`,
            transition: animate && !dragPx ? `transform ${SLIDE_MS}ms cubic-bezier(0.25, 0.8, 0.25, 1)` : 'none',
          }}
          onTransitionEnd={(e) => e.target === e.currentTarget && settle()}
        >
          {track.map((s, i) => {
            const copy = COUNT > 1 && (i === 0 || i === COUNT + 1);
            const n = COUNT > 1 ? i : 1;
            const first = n === 1 || i === COUNT + 1;
            const showImg = first || restReady;
            const body = (
              <>
                {s.src ? (
                  <img
                    src={showImg ? s.src : undefined}
                    srcSet={showImg ? s.srcSet : undefined}
                    sizes={SIZES}
                    onLoad={n === 1 && !copy ? loadRest : undefined}
                    onError={n === 1 && !copy ? loadRest : undefined}
                    alt={copy ? '' : s.alt}
                    width={960}
                    height={540}
                    loading={n === 1 ? 'eager' : 'lazy'}
                    {...{ fetchpriority: n === 1 && !copy ? 'high' : 'low' }}
                    decoding="async"
                    draggable={false}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  s.poster && <Poster poster={s.poster} />
                )}
                {/* Caption: plain facts over a soft shade - a place's name, or an event's when, what and where. */}
                <span className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 via-black/35 to-transparent px-4 pb-3 pt-12 text-white">
                  {s.meta && <span className="block text-[12px] font-semibold text-white/85">{s.meta}</span>}
                  <span className="block truncate font-display text-[18px] font-bold leading-tight tracking-[-0.01em] md:text-[24px]">{s.title}</span>
                  {s.note && <span className="mt-0.5 block truncate text-[12px] text-white/75">{s.note}</span>}
                </span>
              </>
            );
            return (
              <li
                key={copy ? `copy-${i}` : s.key}
                aria-hidden={copy || (COUNT > 1 && i !== pos) ? 'true' : undefined}
                aria-roledescription={copy ? undefined : 'slide'}
                aria-label={copy ? undefined : t('home.slideOf', { n, total: COUNT })}
                className="relative h-full w-full shrink-0"
              >
                {s.to && !copy ? (
                  <Link to={s.to} draggable={false} tabIndex={COUNT > 1 && i !== pos ? -1 : undefined} className="block h-full w-full" aria-label={s.label ?? s.title}>
                    {body}
                  </Link>
                ) : (
                  body
                )}
              </li>
            );
          })}
        </ul>
      </div>
      {COUNT > 1 && (
        <div className="mt-1.5 flex justify-center" role="group" aria-label={t('home.slidesLabel')}>
          {slides.map((s, i) => (
            <button
              key={`dot-${s.key}`}
              type="button"
              onClick={() => go(() => i + 1)}
              aria-label={t('home.showSlide', { n: i + 1, total: COUNT })}
              aria-current={i === active ? 'true' : undefined}
              className="-mx-1.5 -my-1 flex h-8 w-8 items-center justify-center"
            >
              <span
                aria-hidden="true"
                // Width change drawn with transform (compositor only, no layout on every slide).
                className={cn(
                  'h-1.5 w-5 rounded-full transition-[transform,background-color] duration-300',
                  i === active ? 'bg-primary' : 'scale-x-[0.4] bg-primary/25',
                )}
              />
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

/** The showcase's placeholder while Home's data decides between events and places: same size, no jump. */
export function ShowcaseSkeleton() {
  return (
    <div className="mx-auto mt-5 w-[calc(100%-2rem)]" aria-hidden="true">
      <Skeleton className="mb-2.5 h-6 w-44" />
      <Skeleton className="aspect-[16/9] w-full rounded-hero" />
      <div className="h-[30px]" />
    </div>
  );
}

/** The places version of the showcase. */
export function TenaliBannerCarousel() {
  const { t } = useTranslation();
  const slides = usePlaceSlides();
  return <TenaliShowcase id="home-showcase-title" slides={slides} title={t('home.showcase.placesTitle')} />;
}
