import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ChevronLeft, ChevronRight, Pause, Play, TicketPercent } from 'lucide-react';
import { cldUrl } from '../../../lib/cloudinary.js';
import { formatIsoDate } from '../../../lib/dates.js';
import { photo } from '../../../lib/photos.js';
import { cn } from '../../../lib/cn.js';

/** Time on each slide, and how long a touch or drag keeps it still afterwards. */
export const TOP_BANNER_MS = 4500;
const RESUME_AFTER_TOUCH_MS = 6000;
const SWIPE_PX = 45;
const MAX_OFFERS = 4;

/**
 * Campus slides, in order. Only verified labels: a photograph is named for what its source
 * says it shows (the building photo does not say which block, so it is "Vignan campus").
 * Only keys with a genuine, licensed photograph show; the rest are skipped (no placeholders),
 * so adding a photograph (credits.json `file`) is all it takes to bring a slide back.
 */
// The campus photographs are pictures only: they opened the Campus Guide and Careers, both removed in Dec 2026.
const CAMPUS_SLIDES = [
  { key: 'campus-a-block', center: true },
  { key: 'campus-h-block', center: true },
  { key: 'campus-main' },
  { key: 'campus-innovation' },
  { key: 'campus-library' },
  { key: 'campus-sports' },
];

const reducedMotion = () =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Offers whose validity has not ended (the server already sends only live ones; a cached feed may be older). */
export function liveOffers(offers, now = Date.now()) {
  return (offers ?? []).filter((o) => !o.validTo || new Date(o.validTo).getTime() >= now).slice(0, MAX_OFFERS);
}

function useSlides(offers) {
  const { t, i18n } = useTranslation();
  return useMemo(() => {
    const offerSlides = liveOffers(offers).map((o) => ({
      id: `offer-${o.id}`,
      kind: 'offer',
      to: `/offers/${o.id}`,
      image: o.image?.url ? { src: cldUrl(o.image.url, { w: 960, h: 420 }), srcSet: undefined } : null,
      fallback: photo('campus-main'), // no offer photo: the campus behind a navy veil
      tag: o.discountLabel,
      title: o.title,
      line: o.business?.name,
      validity: o.validToDate ? t('home.top.validTill', { date: formatIsoDate(o.validToDate, i18n.language) }) : null,
      cta: t('home.top.viewOffer'),
    }));
    const campusSlides = CAMPUS_SLIDES.map(({ key, to, center }) => {
      const p = photo(key);
      if (!p || p.isArt) return null; // real photographs only
      return {
        id: key,
        kind: 'campus',
        center: Boolean(center),
        to,
        image: { src: p.src, srcSet: p.srcSet },
        title: t(`home.top.places.${key}`),
        line: t(`home.top.captions.${key}`),
        credit: p.credit?.author ? p.credit : null, // the owner's own photographs carry no credit line
      };
    }).filter(Boolean);
    return [...offerSlides, ...campusSlides];
  }, [offers, t, i18n.language]);
}

function Slide({ s, eager, hidden }) {
  const { t } = useTranslation();
  const img = s.image ?? s.fallback;
  // Offers open the offer; campus photographs are not links (nothing to focus or tap through to).
  const Frame = s.to ? Link : 'div';
  const frameProps = s.to ? { to: s.to, tabIndex: hidden ? -1 : 0 } : {};
  return (
    <Frame
      {...frameProps}
      draggable={false}
      className="relative block h-full w-full select-none overflow-hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white"
    >
      {img && (
        <img
          src={img.src}
          srcSet={img.srcSet}
          sizes="(min-width: 58rem) 54rem, calc(100vw - 2rem)"
          alt=""
          width={960}
          height={420}
          draggable={false}
          loading={eager ? 'eager' : 'lazy'}
          decoding="async"
          // The slide on screen first; its neighbours (ready for a swipe) after it.
          {...(eager ? { fetchpriority: hidden ? 'low' : 'high' } : {})}
          className={cn('absolute inset-0 h-full w-full object-cover', s.kind === 'campus' && (s.center ? 'object-center' : 'object-[70%_50%]'))}
        />
      )}
      {/* Contrast only where the words sit: bottom-left, never a full dark wash over the photo. */}
      <span
        aria-hidden="true"
        className={cn(
          'absolute inset-0',
          s.kind === 'offer' && !s.image
            ? 'bg-[linear-gradient(100deg,rgba(23,37,84,0.94)_0%,rgba(23,37,84,0.82)_55%,rgba(49,86,163,0.55)_100%)]'
            : 'bg-[linear-gradient(to_top,rgba(15,23,52,0.82)_0%,rgba(15,23,52,0.35)_45%,rgba(15,23,52,0)_75%)]',
        )}
      />
      <span className="absolute inset-x-0 bottom-0 flex flex-col items-start gap-1 p-4 pb-9 pr-16 text-white md:px-16 md:pb-10 md:pt-6">
        {s.kind === 'offer' ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-[#8B7AE8] px-2 py-0.5 text-[11.5px] font-bold uppercase tracking-[0.04em]">
            <TicketPercent className="h-3.5 w-3.5" aria-hidden="true" />
            {t('home.top.offer')}
            {s.tag ? ` · ${s.tag}` : ''}
          </span>
        ) : null}
        <span className="line-clamp-2 font-display text-[clamp(1.2rem,5.2vw,1.75rem)] font-bold leading-[1.15] [text-shadow:0_1px_3px_rgba(0,0,0,0.35)]">
          {s.title}
        </span>
        {(s.line || s.validity) && (
          <span className="line-clamp-1 text-[13px] text-white/85 md:text-[14px]">{[s.line, s.validity].filter(Boolean).join(' · ')}</span>
        )}
        {s.cta && (
          <span className="mt-1.5 inline-flex min-h-[34px] items-center rounded-full bg-white px-3.5 text-[13px] font-semibold text-[#172554]">{s.cta}</span>
        )}
      </span>
      {s.credit && (
        <span className="absolute right-3 top-2 rounded bg-black/30 px-1.5 text-[10px] text-white/80">
          {t('home.photoBy', { name: `${s.credit.author}, ${s.credit.licence}` })}
        </span>
      )}
    </Frame>
  );
}

/**
 * The top of Home: live offers first, then the genuine Vignan photographs available (never a
 * placeholder; the building photograph is always there, so it is never empty). A transform track with a copy of the
 * last slide before the first and of the first after the last, so it loops forward forever
 * without rewinding. Moves every 4.5 s; swipe or drag, arrows (wide screens) and dots move it
 * by hand. Pauses while touched, hovered or focused, when the tab is hidden, with its pause
 * button (WCAG 2.2.2), and never moves by itself for people who prefer reduced motion.
 */
export function TopBanner({ offers }) {
  const { t } = useTranslation();
  const slides = useSlides(offers);
  const count = slides.length;
  const loop = count > 1;
  const track = loop ? [slides[count - 1], ...slides, slides[0]] : slides;

  const [pos, setPos] = useState(loop ? 1 : 0); // index into `track`
  const [animate, setAnimate] = useState(true);
  const [paused, setPaused] = useState(reducedMotion);
  const [holding, setHolding] = useState(false);
  const [dragX, setDragX] = useState(0);
  const drag = useRef(null); // { x, y, id, moved }
  const touchTimer = useRef(null);

  // A new set of slides (offers arrived, expired) starts again from the first.
  useEffect(() => {
    setAnimate(false);
    setPos(loop ? 1 : 0);
  }, [count, loop]);

  // After a jump without animation, turn animation back on for the next move.
  useEffect(() => {
    if (animate) return undefined;
    const id = requestAnimationFrame(() => requestAnimationFrame(() => setAnimate(true)));
    return () => cancelAnimationFrame(id);
  }, [animate]);

  const go = useCallback(
    (delta) => {
      if (!loop) return;
      setAnimate(true);
      setPos((p) => Math.min(count + 1, Math.max(0, p + delta)));
    },
    [loop, count],
  );
  const goTo = (i) => {
    setAnimate(true);
    setPos(i + 1);
  };

  // At a copy, jump to the real slide it copies, without animation: the loop never shows a rewind.
  const onTransitionEnd = (e) => {
    if (e.target !== e.currentTarget) return;
    if (pos === 0) {
      setAnimate(false);
      setPos(count);
    } else if (pos === count + 1) {
      setAnimate(false);
      setPos(1);
    }
  };

  // Auto-advance.
  useEffect(() => {
    if (!loop || paused || holding || dragX) return undefined;
    const id = setTimeout(() => {
      if (document.visibilityState === 'visible') go(1);
    }, TOP_BANNER_MS);
    return () => clearTimeout(id);
  }, [loop, paused, holding, dragX, pos, go]);

  useEffect(() => () => clearTimeout(touchTimer.current), []);

  const hold = () => {
    clearTimeout(touchTimer.current);
    setHolding(true);
  };
  const release = () => {
    clearTimeout(touchTimer.current);
    touchTimer.current = setTimeout(() => setHolding(false), RESUME_AFTER_TOUCH_MS);
  };

  // Swipe (touch) and drag (mouse): the track follows the finger, then settles on a slide.
  const onPointerDown = (e) => {
    if (!loop || (e.pointerType === 'mouse' && e.button !== 0)) return;
    drag.current = { x: e.clientX, y: e.clientY, id: e.pointerId, moved: false, horizontal: null };
    hold();
  };
  const onPointerMove = (e) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (d.horizontal === null && (Math.abs(dx) > 6 || Math.abs(dy) > 6)) {
      d.horizontal = Math.abs(dx) > Math.abs(dy);
      if (d.horizontal) e.currentTarget.setPointerCapture?.(e.pointerId);
    }
    if (!d.horizontal) return;
    d.moved = true;
    setDragX(dx);
  };
  const endDrag = (e) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.x;
    if (d.horizontal && Math.abs(dx) > SWIPE_PX) go(dx < 0 ? 1 : -1);
    setDragX(0);
    release();
    // Keep `moved` until the click that follows a drag has been swallowed.
    setTimeout(() => {
      drag.current = null;
    }, 0);
  };

  if (!count) return null;
  const active = loop ? (pos - 1 + count) % count : 0;
  const shift = `translate3d(calc(${-pos * 100}% + ${dragX}px), 0, 0)`;

  return (
    <section
      aria-roledescription="carousel"
      aria-label={t('home.top.label')}
      className="relative mx-auto mt-3 w-[calc(100%-2rem)] overflow-hidden rounded-hero bg-[#172554] shadow-float"
      onPointerEnter={(e) => e.pointerType === 'mouse' && setHolding(true)}
      onPointerLeave={(e) => e.pointerType === 'mouse' && setHolding(false)}
      onFocus={() => setHolding(true)}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setHolding(false)}
    >
      <div
        className="h-[clamp(170px,50vw,210px)] touch-pan-y overflow-hidden md:h-[260px] lg:h-[300px]"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onClickCapture={(e) => {
          if (drag.current?.moved) {
            e.preventDefault();
            e.stopPropagation();
          }
        }}
      >
        <ul
          className="flex h-full will-change-transform"
          style={{
            transform: shift,
            // Reduced motion: an instant move (1 ms, so transitionend still settles the loop).
            transition: animate && !dragX ? `transform ${reducedMotion() ? 1 : 650}ms cubic-bezier(0.22, 0.61, 0.36, 1)` : 'none',
          }}
          onTransitionEnd={onTransitionEnd}
        >
          {track.map((s, i) => {
            const real = loop ? i >= 1 && i <= count : true;
            const near = Math.abs(i - pos) <= 1;
            return (
              <li
                key={`${s.id}-${i}`}
                className="h-full w-full shrink-0"
                aria-hidden={!real || i !== pos ? 'true' : undefined}
                {...(real
                  ? { 'aria-roledescription': 'slide', 'aria-label': t('home.slideOf', { n: (loop ? i - 1 : i) + 1, total: count }) }
                  : {})}
              >
                <Slide s={s} eager={near || i === (loop ? 1 : 0)} hidden={i !== pos} />
              </li>
            );
          })}
        </ul>
      </div>

      {loop && (
        <>
          <button
            type="button"
            onClick={() => go(-1)}
            aria-label={t('home.top.prev')}
            className="absolute left-2 top-1/2 hidden h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-white/85 text-[#172554] shadow hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white md:flex"
          >
            <ChevronLeft className="h-5 w-5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => go(1)}
            aria-label={t('home.top.next')}
            className="absolute right-2 top-1/2 hidden h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-white/85 text-[#172554] shadow hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white md:flex"
          >
            <ChevronRight className="h-5 w-5" aria-hidden="true" />
          </button>
          <div className="absolute bottom-2.5 left-3.5 flex items-center" role="group" aria-label={t('home.slidesLabel')}>
            {slides.map((s, i) => (
              <button
                key={`dot-${s.id}`}
                type="button"
                onClick={() => goTo(i)}
                aria-label={t('home.showSlide', { n: i + 1, total: count })}
                aria-current={i === active ? 'true' : undefined}
                className="flex h-6 items-center px-[3px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                <span
                  aria-hidden="true"
                  className={cn('block h-1.5 rounded-full transition-all duration-300', i === active ? 'w-5 bg-white' : 'w-1.5 bg-white/45')}
                />
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setPaused((p) => !p)}
            aria-label={t(paused ? 'home.playSlides' : 'home.pauseSlides')}
            className="absolute bottom-2 right-2.5 flex h-8 w-8 items-center justify-center rounded-full bg-white/20 text-white ring-1 ring-white/30 backdrop-blur-sm hover:bg-white/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            {paused ? <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" /> : <Pause className="h-3.5 w-3.5 fill-current" aria-hidden="true" />}
          </button>
        </>
      )}
    </section>
  );
}
