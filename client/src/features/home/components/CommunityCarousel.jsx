import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ChevronLeft, ChevronRight, Pause, Play, Users } from 'lucide-react';
import { Section } from '../../../components/ui/Section.jsx';
import { cldUrl } from '../../../lib/cloudinary.js';
import { formatRelative } from '../../../lib/format.js';
import { Avatar } from '../../community/components/PostCard.jsx';

/** Pixels per second for the automatic drift: slow enough to read, never distracting. */
const DRIFT_PX_PER_SEC = 18;
/** After someone touches, scrolls, hovers or focuses the row, it stays still this long. */
const RESUME_AFTER_MS = 5000;

const prefersReducedMotion = () =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** One compact preview: author, time, two lines of text and an optional small thumbnail. Opens the post. */
function CommunityCard({ post }) {
  const { t, i18n } = useTranslation();
  const name = post.author?.name ?? t('community.someone');
  return (
    <Link
      to={`/community/${post.id}`}
      className="flex h-full gap-3 rounded-2xl bg-white p-3 shadow-soft ring-1 ring-black/[0.04] transition-shadow hover:shadow-lift focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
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
        <img src={cldUrl(post.photo.url, { w: 128, h: 128 })} alt="" width={64} height={64} loading="lazy" decoding="async" className="h-16 w-16 shrink-0 self-center rounded-xl object-cover" />
      )}
    </Link>
  );
}

/**
 * Home: community posts as a compact, swipeable row of floating cards. It
 * drifts slowly right to left and loops; any touch, scroll, hover or focus
 * stops it for a while, the pause button stops it for good, and people who
 * prefer reduced motion get no drift at all. Only the row scrolls, never the page.
 */
export function CommunityCarousel({ posts = [] }) {
  const { t } = useTranslation();
  const row = useRef(null);
  const [paused, setPaused] = useState(prefersReducedMotion);
  const [holdUntil, setHoldUntil] = useState(0);
  const count = posts.length;

  const hold = () => setHoldUntil(Date.now() + RESUME_AFTER_MS);

  useEffect(() => {
    const el = row.current;
    if (!el || paused || count < 2 || typeof window.requestAnimationFrame !== 'function') return undefined;
    let frame;
    let last;
    let carry = 0;
    const step = (now) => {
      if (last !== undefined && Date.now() >= holdUntil) {
        const max = el.scrollWidth - el.clientWidth;
        if (max > 0) {
          if (el.scrollLeft >= max - 1) {
            el.scrollTo({ left: 0, behavior: 'smooth' });
            setHoldUntil(Date.now() + 1500); // let the jump back finish before drifting again
          } else {
            carry += ((now - last) / 1000) * DRIFT_PX_PER_SEC;
            const px = Math.floor(carry);
            if (px > 0) {
              el.scrollLeft += px;
              carry -= px;
            }
          }
        }
      }
      last = now;
      frame = window.requestAnimationFrame(step);
    };
    frame = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(frame);
  }, [paused, count, holdUntil]);

  const page = (dir) => {
    const el = row.current;
    if (!el) return;
    hold();
    el.scrollBy({ left: dir * el.clientWidth * 0.8, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  };

  const control =
    'flex h-8 w-8 items-center justify-center rounded-full bg-white text-primary-dark shadow-sm ring-1 ring-line hover:bg-primary-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary';

  return (
    <Section band="line" id="home-community" title={t('home.communityTitle')} subtitle={t('home.communitySubtitle')} to="/community" className="bg-surface-soft pb-4">
      {count === 0 ? (
        <p className="mx-4 flex items-center gap-2 rounded-2xl bg-white p-4 text-sm text-meta shadow-soft ring-1 ring-black/[0.04]">
          <Users className="h-5 w-5 shrink-0 text-primary/60" aria-hidden="true" />
          {t('home.communityEmpty')}
        </p>
      ) : (
        <>
          <ul
            ref={row}
            aria-label={t('home.communityTitle')}
            onPointerDown={hold}
            onPointerEnter={hold}
            onWheel={hold}
            onTouchStart={hold}
            onFocus={hold}
            className="no-scrollbar flex snap-x gap-3 overflow-x-auto overscroll-x-contain px-4 pb-2 pt-1"
          >
            {posts.map((post) => (
              <li key={post.id} className="w-[clamp(15rem,72vw,18rem)] shrink-0 snap-start">
                <CommunityCard post={post} />
              </li>
            ))}
          </ul>
          {count > 1 && (
            <div className="mt-1 flex items-center justify-end gap-2 px-4">
              <button type="button" onClick={() => page(-1)} aria-label={t('home.communityPrev')} className={control}>
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </button>
              <button type="button" onClick={() => setPaused((p) => !p)} aria-label={t(paused ? 'home.communityPlay' : 'home.communityPause')} className={control}>
                {paused ? <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" /> : <Pause className="h-3.5 w-3.5 fill-current" aria-hidden="true" />}
              </button>
              <button type="button" onClick={() => page(1)} aria-label={t('home.communityNext')} className={control}>
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          )}
        </>
      )}
    </Section>
  );
}
