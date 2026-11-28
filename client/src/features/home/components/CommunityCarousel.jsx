import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Pause, Play, Users } from 'lucide-react';
import { Section } from '../../../components/ui/Section.jsx';
import { cldUrl } from '../../../lib/cloudinary.js';
import { formatRelative } from '../../../lib/format.js';
import { Avatar } from '../../community/components/PostCard.jsx';

/** Pixels per second: a slow, steady glide so every card can be read as it passes. */
const SPEED_PX_PER_SEC = 22;
/** After a touch or drag ends, wait this long before gliding again. */
const RESUME_AFTER_MS = 1500;
/** A mouse drag longer than this is a drag, not a click on the card. */
const DRAG_THRESHOLD_PX = 6;

const prefersReducedMotion = () =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** One compact preview: author, time, two lines of text and an optional small thumbnail. Opens the post. */
function CommunityCard({ post, hidden }) {
  const { t, i18n } = useTranslation();
  const name = post.author?.name ?? t('community.someone');
  return (
    <Link
      to={`/community/${post.id}`}
      tabIndex={hidden ? -1 : undefined}
      draggable={false}
      className="flex h-full select-none gap-3 rounded-2xl bg-white p-3 shadow-soft ring-1 ring-black/[0.04] transition-shadow hover:shadow-lift focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
    >
      <span className="flex min-w-0 flex-1 flex-col gap-1.5">
        <span className="flex min-w-0 items-center gap-2">
          <Avatar person={post.author} size="sm" />
          <span className="flex min-w-0 flex-col">
            <span className="truncate text-[14px] font-bold leading-tight text-heading">{name}</span>
            <time dateTime={post.createdAt} className="truncate text-[12px] leading-tight text-meta">
              {formatRelative(post.createdAt, i18n.language)}
            </time>
          </span>
        </span>
        <span className="line-clamp-2 whitespace-pre-line text-[14px] leading-snug text-heading">{post.text}</span>
      </span>
      {post.photo?.url && (
        <img
          src={cldUrl(post.photo.url, { w: 128, h: 128 })}
          alt=""
          width={64}
          height={64}
          loading="lazy"
          decoding="async"
          draggable={false}
          className="h-16 w-16 shrink-0 self-center rounded-xl object-cover"
        />
      )}
    </Link>
  );
}

/**
 * Home: community posts as a slow, continuous ticker, like train carriages
 * passing from right to left. The cards are repeated so the line never ends:
 * when a card leaves on the left, the same card is already queued on the
 * right, and the scroll position wraps by exactly one set's width, so there is
 * no jump or gap. Hovering or touching stops it; swiping (touch) or dragging
 * (mouse) moves it by hand; the pause button stops it for good. With reduced
 * motion it does not move and is a plain swipeable row. Only the row scrolls.
 */
export function CommunityCarousel({ posts = [] }) {
  const { t } = useTranslation();
  const row = useRef(null);
  const [reduced] = useState(prefersReducedMotion);
  const [paused, setPaused] = useState(reduced);
  const [copies, setCopies] = useState(reduced ? 1 : 2);
  const count = posts.length;
  const ticking = !reduced && count > 0;

  // Live interaction state, read by the animation loop without re-rendering.
  const hovering = useRef(false);
  const holdUntil = useRef(0);
  const drag = useRef(null);
  const suppressClick = useRef(false);
  const pos = useRef(0); // exact position (scrollLeft is rounded by browsers)
  const setWidth = useRef(0);

  /** Width of one full set of cards (start of set 2 minus start of set 1). */
  const measure = useCallback(() => {
    const el = row.current;
    if (!el || !ticking) return;
    const items = el.children;
    if (items.length < count * 2) return;
    const w = items[count].offsetLeft - items[0].offsetLeft;
    setWidth.current = w;
    // Enough sets that the row is always longer than the screen plus one set.
    if (w > 0) setCopies(Math.max(2, Math.ceil(el.clientWidth / w) + 2));
  }, [count, ticking]);

  useLayoutEffect(() => {
    measure();
  }, [measure, copies]);

  useEffect(() => {
    if (!ticking || typeof window.ResizeObserver !== 'function' || !row.current) return undefined;
    const ro = new window.ResizeObserver(() => measure());
    ro.observe(row.current);
    return () => ro.disconnect();
  }, [measure, ticking]);

  /** Keep the position inside the first set so the loop is endless both ways. */
  const wrap = useCallback(() => {
    const el = row.current;
    const w = setWidth.current;
    if (!el || w <= 0) return;
    let x = el.scrollLeft;
    if (x >= w) x -= w;
    else if (x <= 0) x += w;
    else return;
    el.scrollLeft = x;
    pos.current = x;
  }, []);

  // The glide: a little further left on every frame while nobody is interacting.
  useEffect(() => {
    const el = row.current;
    if (!el || !ticking || paused || typeof window.requestAnimationFrame !== 'function') return undefined;
    let frame;
    let last;
    pos.current = el.scrollLeft;
    const step = (now) => {
      const idle = !hovering.current && !drag.current && Date.now() >= holdUntil.current;
      if (last !== undefined && idle && setWidth.current > 0) {
        // Pick up any position the person left it at by swiping.
        if (Math.abs(el.scrollLeft - pos.current) > 1) pos.current = el.scrollLeft;
        pos.current += (Math.min(now - last, 100) / 1000) * SPEED_PX_PER_SEC;
        if (pos.current >= setWidth.current) pos.current -= setWidth.current;
        el.scrollLeft = pos.current;
      }
      last = now;
      frame = window.requestAnimationFrame(step);
    };
    frame = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(frame);
  }, [ticking, paused]);

  const holdForAWhile = () => {
    holdUntil.current = Date.now() + RESUME_AFTER_MS;
  };

  // Mouse drag (touch screens scroll natively).
  const onPointerDown = (e) => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    drag.current = { x: e.clientX, left: row.current.scrollLeft, moved: false };
  };
  const onPointerMove = (e) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x;
    if (!d.moved && Math.abs(dx) < DRAG_THRESHOLD_PX) return;
    d.moved = true;
    row.current.scrollLeft = d.left - dx;
    if (ticking) {
      const before = row.current.scrollLeft;
      wrap();
      d.left += row.current.scrollLeft - before;
    }
  };
  const endDrag = () => {
    if (drag.current?.moved) suppressClick.current = true;
    drag.current = null;
    holdForAWhile();
  };

  return (
    <Section band="line" id="home-community" title={t('home.communityTitle')} subtitle={t('home.communitySubtitle')} to="/community" className="bg-surface-soft pb-4">
      {count === 0 ? (
        <p className="mx-4 flex items-center gap-2 rounded-2xl bg-white p-4 text-sm text-meta shadow-soft ring-1 ring-black/[0.04]">
          <Users className="h-5 w-5 shrink-0 text-primary/60" aria-hidden="true" />
          {t('home.communityEmpty')}
        </p>
      ) : (
        <div className="flex flex-col">
          <ul
            ref={row}
            aria-label={t('home.communityTitle')}
            onPointerEnter={(e) => {
              if (e.pointerType === 'mouse') hovering.current = true;
            }}
            onPointerLeave={(e) => {
              if (e.pointerType === 'mouse') hovering.current = false;
              if (drag.current) endDrag();
            }}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={() => drag.current && endDrag()}
            onTouchStart={() => {
              holdUntil.current = Number.POSITIVE_INFINITY;
            }}
            onTouchEnd={holdForAWhile}
            onTouchCancel={holdForAWhile}
            // A swipe past either end carries straight on into the repeated cards.
            onScroll={ticking ? wrap : undefined}
            onFocus={() => {
              hovering.current = true;
            }}
            onBlur={() => {
              hovering.current = false;
            }}
            onClickCapture={(e) => {
              if (suppressClick.current) {
                e.preventDefault();
                e.stopPropagation();
                suppressClick.current = false;
              }
            }}
            className="no-scrollbar flex cursor-grab gap-3 overflow-x-auto overscroll-x-contain px-4 pb-2 pt-1 active:cursor-grabbing"
          >
            {Array.from({ length: ticking ? copies : 1 }, (_, c) =>
              posts.map((post) => (
                <li key={`${c}-${post.id}`} aria-hidden={c > 0 ? 'true' : undefined} className="w-[clamp(15rem,72vw,18rem)] shrink-0">
                  <CommunityCard post={post} hidden={c > 0} />
                </li>
              )),
            )}
          </ul>
          {ticking && (
            <button
              type="button"
              onClick={() => setPaused((p) => !p)}
              aria-label={t(paused ? 'home.communityPlay' : 'home.communityPause')}
              className="ml-auto mr-4 mt-1 flex h-8 w-8 items-center justify-center rounded-full bg-white text-primary-dark shadow-sm ring-1 ring-line hover:bg-primary-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              {paused ? <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" /> : <Pause className="h-3.5 w-3.5 fill-current" aria-hidden="true" />}
            </button>
          )}
        </div>
      )}
    </Section>
  );
}
