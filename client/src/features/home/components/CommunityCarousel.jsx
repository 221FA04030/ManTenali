import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { MessageCircle, Users } from 'lucide-react';
import { Section } from '../../../components/ui/Section.jsx';
import { cldUrl } from '../../../lib/cloudinary.js';
import { formatRelative } from '../../../lib/format.js';
import { Avatar, LikeButton } from '../../community/components/PostCard.jsx';

/** Pixels per second: a slow, steady glide so every card can be read as it passes. */
const SPEED_PX_PER_SEC = 22;
/** After a touch or drag ends, wait this long before gliding again. */
const RESUME_AFTER_MS = 1500;
/** A mouse drag longer than this is a drag, not a click on the card. */
const DRAG_THRESHOLD_PX = 6;

const prefersReducedMotion = () =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * One compact post card: avatar, name and time, two lines of text and an
 * optional small thumbnail (opens the post), then Like and Comment.
 */
function CommunityCard({ post, hidden }) {
  const { t, i18n } = useTranslation();
  const name = post.author?.name ?? t('community.someone');
  return (
    <article className="relative flex h-full select-none flex-col rounded-2xl bg-white p-3 pb-1.5 shadow-card ring-1 ring-line">
      <Link
        to={`/community/${post.id}`}
        tabIndex={hidden ? -1 : undefined}
        draggable={false}
        className="flex min-w-0 flex-1 gap-3 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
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
            width={56}
            height={56}
            loading="lazy"
            decoding="async"
            draggable={false}
            className="h-14 w-14 shrink-0 self-center rounded-xl object-cover"
          />
        )}
      </Link>
      <div className="-ml-2 mt-1 flex items-center gap-0.5">
        <LikeButton post={post} tabIndex={hidden ? -1 : undefined} className="min-h-[36px] px-2 text-[13px]" />
        <Link
          to={`/community/${post.id}#comments`}
          tabIndex={hidden ? -1 : undefined}
          draggable={false}
          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full px-2 text-[13px] font-semibold text-ink-muted hover:bg-brand-50"
        >
          <MessageCircle className="h-[18px] w-[18px]" aria-hidden="true" />
          <span aria-hidden="true">{post.commentCount}</span>
          <span className="sr-only">{t('community.commentsName', { count: post.commentCount })}</span>
        </Link>
      </div>
    </article>
  );
}

/**
 * Home: community posts as a slow, continuous ticker, like train carriages
 * passing from right to left. The cards are repeated so the line never ends:
 * when a card leaves on the left, the same card is already queued on the
 * right, and the scroll position wraps by exactly one set's width, so there is
 * no jump or gap. Hovering or touching stops it; swiping (touch) or dragging
 * (mouse) moves it by hand. With reduced
 * motion it does not move and is a plain swipeable row. Only the row scrolls.
 */
export function CommunityCarousel({ posts = [] }) {
  const { t } = useTranslation();
  const row = useRef(null);
  const [reduced] = useState(prefersReducedMotion);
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
  const synced = useRef(true); // false after the person scrolled the row: read its position once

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
  // Runs only while the row is on screen (no work at all while the page is scrolled
  // elsewhere), and only writes the scroll position: it reads it back just once after
  // the person has moved the row themselves, so each frame causes no forced layout.
  useEffect(() => {
    const el = row.current;
    if (!el || !ticking || typeof window.requestAnimationFrame !== 'function') return undefined;
    let frame = 0;
    let last;
    pos.current = el.scrollLeft;
    const step = (now) => {
      const idle = !hovering.current && !drag.current && Date.now() >= holdUntil.current;
      if (last !== undefined && idle && setWidth.current > 0) {
        // Pick up the position the person left it at by swiping or dragging.
        if (!synced.current) {
          pos.current = el.scrollLeft;
          synced.current = true;
        }
        pos.current += (Math.min(now - last, 100) / 1000) * SPEED_PX_PER_SEC;
        if (pos.current >= setWidth.current) pos.current -= setWidth.current;
        el.scrollLeft = pos.current;
      }
      last = now;
      frame = window.requestAnimationFrame(step);
    };
    const start = () => {
      if (frame) return;
      last = undefined;
      frame = window.requestAnimationFrame(step);
    };
    const stop = () => {
      window.cancelAnimationFrame(frame);
      frame = 0;
    };
    if (typeof window.IntersectionObserver !== 'function') {
      start();
      return stop;
    }
    const io = new window.IntersectionObserver(([entry]) => (entry.isIntersecting ? start() : stop()));
    io.observe(el);
    return () => {
      io.disconnect();
      stop();
    };
  }, [ticking]);

  const holdForAWhile = () => {
    holdUntil.current = Date.now() + RESUME_AFTER_MS;
  };

  // Mouse drag (touch screens scroll natively).
  const onPointerDown = (e) => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    drag.current = { x: e.clientX, left: row.current.scrollLeft, moved: false };
    synced.current = false;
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
        <div>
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
              synced.current = false;
            }}
            onWheel={() => {
              synced.current = false;
              holdForAWhile();
            }}
            onTouchEnd={holdForAWhile}
            onTouchCancel={holdForAWhile}
            // A swipe past either end carries straight on into the repeated cards.
            // (Only for the person's own scrolling; the glide wraps by itself.)
            onScroll={ticking ? () => (!synced.current || drag.current) && wrap() : undefined}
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
        </div>
      )}
    </Section>
  );
}
