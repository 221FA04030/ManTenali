import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowRight, Clock, MapPin } from 'lucide-react';
import { cldUrl } from '../../../lib/cloudinary.js';
import { formatIsoDate, formatLocalTime } from '../../../lib/dates.js';
import { cn } from '../../../lib/cn.js';
import { Skeleton } from '../../../components/ui/Skeleton.jsx';
import { TenaliBannerCarousel } from './TenaliBannerCarousel.jsx';
import { categoryName } from '../../categories/api.js';

/**
 * Events that belong in "Happening in Tenali": real events from GET /home that
 * are not cancelled and have not ended (the server already drops ended ones;
 * this also covers a feed cached for a minute). Soonest first.
 */
export function spotlightEvents(events, now = Date.now()) {
  return (events ?? [])
    .filter((e) => e && !e.isCancelled && e.startLocal && new Date(e.endAt).getTime() > now)
    .sort((a, b) => new Date(a.startAt) - new Date(b.startAt));
}

function dayParts(startLocal, lang) {
  const [y, m, d] = startLocal.slice(0, 10).split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  const loc = lang === 'te' ? 'te-IN' : 'en-IN';
  return {
    day: d,
    month: new Intl.DateTimeFormat(loc, { month: 'short', timeZone: 'UTC' }).format(date),
    weekday: new Intl.DateTimeFormat(loc, { weekday: 'long', timeZone: 'UTC' }).format(date),
  };
}

/** One event as a large card: its own photo, or (without one) a printed date poster. */
function SpotlightCard({ event: e, single }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const { day, month, weekday } = dayParts(e.startLocal, lang);
  const live = new Date(e.startAt).getTime() <= Date.now();
  const time = e.allDay ? t('events.allDay') : `${formatLocalTime(e.startLocal, lang)} – ${formatLocalTime(e.endLocal, lang)}`;
  const venue = [e.venue?.name, e.venue?.area].filter(Boolean).join(', ');
  const img = e.bannerImage?.url;

  return (
    <Link
      to={`/events/${e.slug}`}
      className="group flex h-full flex-col overflow-hidden rounded-hero bg-white ring-1 ring-line transition-[box-shadow,transform] duration-200 hover:shadow-lift active:scale-[0.99]"
    >
      <span className={cn('relative block shrink-0 overflow-hidden', img ? (single ? 'aspect-[16/8]' : 'aspect-[16/9]') : 'aspect-[16/7]')}>
        {img ? (
          <>
            <img
              src={cldUrl(img, { w: 720, h: 405 })}
              alt=""
              width={720}
              height={405}
              loading="lazy"
              decoding="async"
              className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
            />
            <span aria-hidden="true" className="absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-transparent" />
            <span className="absolute bottom-3 left-3 flex flex-col items-center rounded-xl bg-white px-2.5 py-1.5 text-heading shadow-card">
              <span className="font-display text-[24px] font-semibold leading-none">{day}</span>
              <span className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-accent">{month}</span>
            </span>
          </>
        ) : (
          // No photo: the date itself is the picture - a printed event poster.
          <span aria-hidden="true" className="flex h-full w-full items-end justify-between bg-primary-dark p-4 text-white">
            <span className="flex flex-col">
              <span className="text-[11px] font-bold uppercase tracking-[0.18em] text-white/60">{weekday}</span>
              <span className="font-display text-[56px] font-semibold leading-[0.9]">{day}</span>
              <span className="mt-1 font-display text-[22px] italic leading-none text-[#F2C38F]">{month}</span>
            </span>
            <span className="max-w-[55%] text-right text-[12px] leading-snug text-white/70">{e.category ? categoryName(e.category, lang) : e.organizerName}</span>
          </span>
        )}
        {live && (
          <span className="absolute right-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-white px-2.5 py-1 text-[11.5px] font-bold text-heading shadow-card">
            <span className="h-2 w-2 animate-pulse rounded-full bg-accent" aria-hidden="true" />
            {t('home.spotlight.now')}
          </span>
        )}
      </span>
      <span className="flex flex-1 flex-col gap-1.5 p-4">
        <span className="font-display text-[20px] font-semibold leading-tight text-heading group-hover:text-primary-dark">{e.title}</span>
        <span className="flex flex-col gap-0.5 text-[13px] text-meta">
          <span className="inline-flex items-center gap-1.5">
            <Clock className="h-3.5 w-3.5 shrink-0 text-accent" strokeWidth={2} aria-hidden="true" />
            <span className="truncate">
              {formatIsoDate(e.startLocal.slice(0, 10), lang)} · {time}
            </span>
          </span>
          {venue && (
            <span className="inline-flex min-w-0 items-center gap-1.5">
              <MapPin className="h-3.5 w-3.5 shrink-0 text-accent" strokeWidth={2} aria-hidden="true" />
              <span className="truncate">{venue}</span>
            </span>
          )}
        </span>
        {e.description && <span className="line-clamp-2 text-[13.5px] leading-snug text-ink-muted">{e.description}</span>}
      </span>
    </Link>
  );
}

/** The upcoming events as Home's lead section: one wide card, or a swipeable row. */
function EventsLead({ events }) {
  const { t } = useTranslation();
  const single = events.length === 1;
  return (
    <section aria-labelledby="home-spotlight-title" className="mt-5 w-full px-4">
      <div className="mb-2.5 flex items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-accent">{t('home.spotlight.kicker')}</p>
          <h2 id="home-spotlight-title" className="font-display text-[24px] font-semibold leading-tight text-heading">
            {t('home.spotlight.title')}
          </h2>
        </div>
        <Link to="/events" className="group inline-flex min-h-tap shrink-0 items-center gap-1 text-[14px] font-semibold text-primary hover:text-primary-dark">
          {t('home.spotlight.all')}
          <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
        </Link>
      </div>
      {single ? (
        <SpotlightCard event={events[0]} single />
      ) : (
        <ul className="no-scrollbar -mx-4 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 pb-1">
          {events.map((e) => (
            <li key={e.id} className="w-[min(86%,22rem)] shrink-0 snap-start">
              <SpotlightCard event={e} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/**
 * Home's lead section. With upcoming Tenali events: "Happening in Tenali"
 * (real events, never padded or invented). Without any: the Tenali places
 * postcard (real, credited photographs). While Home's data loads, a quiet
 * placeholder of the same size, so the page doesn't jump between the two.
 */
export function EventSpotlight({ events, loading }) {
  if (loading) {
    return (
      <div className="mx-auto mt-4 w-[calc(100%-2rem)] max-w-[48rem]" aria-hidden="true">
        <Skeleton className="aspect-[16/9] w-full rounded-hero" />
      </div>
    );
  }
  const upcoming = spotlightEvents(events);
  return upcoming.length > 0 ? <EventsLead events={upcoming} /> : <TenaliBannerCarousel />;
}
