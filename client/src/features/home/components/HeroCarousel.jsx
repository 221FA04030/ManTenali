import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Briefcase, CalendarDays, Pause, Play, TicketPercent } from 'lucide-react';
import { cldUrl } from '../../../lib/cloudinary.js';
import { formatIsoDate } from '../../../lib/dates.js';
import { cn } from '../../../lib/cn.js';

const AUTO_MS = 4000;
/** After a touch, wait this long before moving on by itself again. */
const RESUME_AFTER_TOUCH_MS = 6000;

/** Title, line under it, place, link and photo for one banner item from GET /home. */
export function heroSlide({ type, item }, t, lang) {
  if (type === 'event') {
    return {
      to: `/events/${item.slug}`,
      place: item.venue?.area || t('home.tenali'),
      subtitle: [formatIsoDate(item.startLocal?.slice(0, 10), lang), item.venue?.name].filter(Boolean).join(', '),
      image: item.bannerImage,
      icon: CalendarDays,
    };
  }
  if (type === 'offer') {
    return {
      to: `/offers/${item.id}`,
      place: item.business?.area || t('home.tenali'),
      subtitle: [item.discountLabel, item.business?.name].filter(Boolean).join(', '),
      image: item.image,
      icon: TicketPercent,
    };
  }
  // type 'news': a pinned opportunity (the only news type the app still offers).
  return { to: `/news/${item.slug}`, place: t('home.tenali'), subtitle: item.summary, image: item.coverImage, icon: Briefcase };
}

const prefersReducedMotion = () =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Hero carousel overlapping the green header (DOCS/refrence.jpeg), filled from
 * the GET /home banner: pinned opportunities, next events and live offers. Swipe (scroll
 * snap), clickable dots, and it moves on every 4 s. It pauses while touched,
 * hovered or focused, when the tab is hidden, with the pause button (WCAG 2.2.2),
 * and never moves by itself for people who prefer reduced motion.
 */
export function HeroCarousel({ items, className = '-mt-10' }) {
  const { t, i18n } = useTranslation();
  const scroller = useRef(null);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(prefersReducedMotion);
  const [holding, setHolding] = useState(false); // hover, focus or a recent touch
  const touchTimer = useRef(null);
  const count = items?.length ?? 0;

  const goTo = useCallback((i) => {
    const el = scroller.current;
    if (!el) return;
    const slide = el.children[i];
    if (slide) el.scrollTo({ left: slide.offsetLeft, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  }, []);

  // Which slide is in view (after a swipe, a dot or the timer).
  useEffect(() => {
    const el = scroller.current;
    if (!el || typeof IntersectionObserver === 'undefined') return undefined;
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) setIndex(Number(e.target.dataset.index));
      },
      { root: el, threshold: 0.6 },
    );
    [...el.children].forEach((c) => io.observe(c));
    return () => io.disconnect();
  }, [count]);

  // Auto-advance.
  useEffect(() => {
    if (count < 2 || paused || holding) return undefined;
    const id = setInterval(() => {
      if (document.visibilityState === 'visible') goTo((index + 1) % count);
    }, AUTO_MS);
    return () => clearInterval(id);
  }, [count, paused, holding, index, goTo]);

  useEffect(() => () => clearTimeout(touchTimer.current), []);

  if (!count) return null;
  const onTouchStart = () => {
    clearTimeout(touchTimer.current);
    setHolding(true);
  };
  const onTouchEnd = () => {
    clearTimeout(touchTimer.current);
    touchTimer.current = setTimeout(() => setHolding(false), RESUME_AFTER_TOUCH_MS);
  };

  return (
    <section
      aria-roledescription="carousel"
      aria-label={t('home.heroLabel')}
      className={cn('relative z-10 mx-4 overflow-hidden rounded-hero bg-white ring-1 ring-line', className)}
      onPointerEnter={(e) => e.pointerType === 'mouse' && setHolding(true)}
      onPointerLeave={(e) => e.pointerType === 'mouse' && setHolding(false)}
      onFocus={() => setHolding(true)}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setHolding(false)}
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
    >
      <ul ref={scroller} className="no-scrollbar flex aspect-[2.6/1] max-h-[190px] min-h-[148px] w-full snap-x snap-mandatory overflow-x-auto">
        {items.map((entry, i) => {
          const s = heroSlide(entry, t, i18n.language);
          const Icon = s.icon;
          // Without a photo the slide is a printed notice (paper, ink, a coloured rule), not a green poster.
          const notice = !s.image?.url;
          return (
            <li
              key={`${entry.type}-${entry.item.id}`}
              data-index={i}
              aria-roledescription="slide"
              aria-label={t('home.slideOf', { n: i + 1, total: count })}
              className="relative h-full w-full shrink-0 snap-center"
            >
              <Link to={s.to} className="block h-full w-full focus-visible:ring-inset focus-visible:ring-white" tabIndex={i === index ? 0 : -1}>
                {s.image?.url ? (
                  <img
                    src={cldUrl(s.image.url, { w: 960, h: 400 })}
                    alt=""
                    width={960}
                    height={400}
                    loading={i === 0 ? 'eager' : 'lazy'}
                    decoding="async"
                    className="absolute inset-0 h-full w-full object-cover"
                  />
                ) : (
                  <span aria-hidden="true" className="absolute inset-y-0 left-0 w-1.5 bg-accent" />
                )}
                {!notice && <span aria-hidden="true" className="absolute inset-0 bg-[linear-gradient(to_top,rgba(0,0,0,0.7),rgba(0,0,0,0.1)_60%,transparent)]" />}
                <span className={cn('absolute inset-0 flex flex-col px-5 pb-9 pr-12', notice ? 'justify-start pt-4 text-heading' : 'justify-end text-white')}>
                  <span className={cn('inline-flex items-center gap-1.5 text-[13px] font-semibold', notice ? 'text-accent' : 'text-white/85')}>
                    <Icon className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                    {s.place}
                  </span>
                  <span className={cn('mt-1.5 line-clamp-2 font-display text-[clamp(1.25rem,5.4vw,1.625rem)] font-bold leading-[1.15]', !notice && '[text-shadow:0_1px_3px_rgba(0,0,0,0.35)]')}>
                    {entry.item.title}
                  </span>
                  {s.subtitle && <span className={cn('mt-1 line-clamp-1 text-[13.5px]', notice ? 'text-meta' : 'text-white/90')}>{s.subtitle}</span>}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
      {count > 1 && (
        <>
          <div className="absolute bottom-2 left-3 flex rounded-full bg-white/85 px-1" role="group" aria-label={t('home.slidesLabel')}>
            {items.map((entry, i) => (
              <button
                key={`dot-${entry.type}-${entry.item.id}`}
                type="button"
                onClick={() => goTo(i)}
                aria-label={t('home.showSlide', { n: i + 1, total: count })}
                aria-current={i === index ? 'true' : undefined}
                className="-mx-[9px] -my-1 flex h-8 w-8 items-center justify-center focus-visible:ring-white"
              >
                <span aria-hidden="true" className={cn('h-2 w-2 rounded-full transition-colors', i === index ? 'bg-heading' : 'bg-heading/25')} />
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setPaused((p) => !p)}
            aria-label={t(paused ? 'home.playSlides' : 'home.pauseSlides')}
            className="absolute bottom-2 right-2 flex h-8 w-8 items-center justify-center rounded-full bg-white/90 text-heading ring-1 ring-line hover:bg-white focus-visible:ring-primary"
          >
            {paused ? <Play className="h-4 w-4 fill-current" aria-hidden="true" /> : <Pause className="h-4 w-4 fill-current" aria-hidden="true" />}
          </button>
        </>
      )}
    </section>
  );
}
