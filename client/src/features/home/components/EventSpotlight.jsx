import { useTranslation } from 'react-i18next';
import { cldUrl } from '../../../lib/cloudinary.js';
import { TENALI_SCENES, photo } from '../../../lib/photos.js';
import { formatLocalTime } from '../../../lib/dates.js';
import { categoryName } from '../../categories/api.js';
import { ShowcaseSkeleton, TenaliBannerCarousel, TenaliShowcase } from './TenaliBannerCarousel.jsx';

/**
 * Events that belong in Home's showcase: real events from GET /home (the server
 * sends only published or cancelled ones that have not ended) that are not
 * cancelled and have not ended - also covering a feed cached for a minute.
 * Soonest first. All events in Mana Tenali are Tenali events.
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
  const f = (o) => new Intl.DateTimeFormat(loc, { ...o, timeZone: 'UTC' }).format(date);
  return { day: d, month: f({ month: 'short' }), weekday: f({ weekday: 'long' }), short: f({ weekday: 'short', day: 'numeric', month: 'short' }) };
}

/** One event as a showcase slide: its own photo (never a stand-in), else its date as a poster. */
/** A Tenali photograph for an event without its own: the same one for the same event every time. */
function sceneFor(id = '') {
  let h = 0;
  for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return photo(TENALI_SCENES[h % TENALI_SCENES.length]);
}

function eventSlide(e, t, lang) {
  const p = dayParts(e.startLocal, lang);
  const live = new Date(e.startAt).getTime() <= Date.now();
  const time = e.allDay ? t('events.allDay') : `${formatLocalTime(e.startLocal, lang)} – ${formatLocalTime(e.endLocal, lang)}`;
  const venue = [e.venue?.name, e.venue?.area].filter(Boolean).join(', ');
  const img = e.bannerImage?.url;
  const meta = `${live ? t('home.spotlight.now') : p.short}, ${time}`;
  return {
    key: e.id,
    to: `/events/${e.slug}`,
    src: img ? cldUrl(img, { w: 960, h: 540 }) : undefined,
    srcSet: img ? `${cldUrl(img, { w: 480, h: 270 })} 480w, ${cldUrl(img, { w: 960, h: 540 })} 960w` : undefined,
    alt: e.title,
    title: e.title,
    meta,
    note: [venue, e.description].filter(Boolean).join('. '),
    label: [e.title, meta, venue].filter(Boolean).join(', '),
    poster: img
      ? undefined
      : { day: p.day, month: p.month, weekday: p.weekday, tag: e.category ? categoryName(e.category, lang) : e.organizerName, backdrop: sceneFor(e.id) },
  };
}

/**
 * Home's showcase, in one place and one form. With upcoming Tenali events it
 * shows them ("Happening in Tenali"); without any - or if Home's data fails -
 * it shows the Tenali places ("Explore Tenali"). Same carousel, size, timing
 * and gestures either way. While Home's data loads, a placeholder of the same
 * size, so the content doesn't flip from places to events in front of people.
 */
export function EventSpotlight({ events, loading }) {
  const { t, i18n } = useTranslation();
  if (loading) return <ShowcaseSkeleton />;
  const upcoming = spotlightEvents(events);
  if (!upcoming.length) return <TenaliBannerCarousel />;
  return (
    <TenaliShowcase
      id="home-showcase-title"
      slides={upcoming.map((e) => eventSlide(e, t, i18n.language))}
      title={t('home.spotlight.title')}
      link={{ to: '/events', label: t('home.spotlight.all') }}
    />
  );
}
