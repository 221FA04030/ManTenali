import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { SectionHeader } from '../../../components/ui/SectionHeader.jsx';
import { CalendarDays, MapPin, Newspaper, TicketPercent } from 'lucide-react';
import { cldUrl } from '../../../lib/cloudinary.js';
import { formatDate } from '../../../lib/format.js';
import { formatIsoDate } from '../../../lib/dates.js';
import { WithModeration } from '../../moderation/components/AdminModerationMenu.jsx';

const BADGE = {
  event: 'bg-primary-light text-primary',
  offer: 'bg-white text-offer-text',
  news: 'bg-white text-news',
};
const PLACEHOLDER_ICON = { event: CalendarDays, offer: TicketPercent, news: Newspaper };

/** Card fields for one event, offer or news item (real data from GET /home). */
function cardOf(type, item, t, lang) {
  if (type === 'event') {
    return {
      to: `/events/${item.slug}`,
      image: item.bannerImage,
      meta: [
        { icon: CalendarDays, text: formatIsoDate(item.startLocal?.slice(0, 10), lang) },
        { icon: MapPin, text: item.venue?.area },
      ],
    };
  }
  if (type === 'offer') {
    return { to: `/offers/${item.id}`, image: item.image, meta: [{ icon: MapPin, text: item.business?.name }] };
  }
  return { to: `/news/${item.slug}`, image: item.coverImage, meta: [{ icon: CalendarDays, text: formatDate(item.publishedAt ?? item.updatedAt, lang) }] };
}

/** Events, offers and news taken in turns, so the row mixes all three. */
export function mixHappening({ events = [], offers = [], news = [] }) {
  const out = [];
  for (let i = 0; i < Math.max(events.length, offers.length, news.length); i += 1) {
    if (events[i]) out.push({ type: 'event', item: events[i] });
    if (offers[i]) out.push({ type: 'offer', item: offers[i] });
    if (news[i]) out.push({ type: 'news', item: news[i] });
  }
  return out;
}

/**
 * The top of a card without a photo: what matters, set in type - an event's
 * date, an offer's discount - on warm paper. No stand-in picture.
 */
function NoPhotoTop({ type, item, icon: Icon, lang }) {
  if (type === 'event' && item.startLocal) {
    const d = new Date(`${item.startLocal.slice(0, 10)}T00:00:00`);
    return (
      <span aria-hidden="true" className="flex h-full w-full flex-col items-center justify-center bg-surface-soft text-primary-dark">
        <span className="font-display text-[40px] font-semibold leading-none">{d.getDate()}</span>
        <span className="mt-1 text-[12px] font-semibold uppercase tracking-[0.14em]">{d.toLocaleDateString(lang === 'te' ? 'te-IN' : 'en-IN', { month: 'short', weekday: 'short' })}</span>
      </span>
    );
  }
  if (type === 'offer' && item.discountLabel) {
    return (
      <span aria-hidden="true" className="flex h-full w-full items-center justify-center bg-surface-soft px-4 text-center">
        <span className="line-clamp-2 font-display text-[26px] font-semibold leading-tight text-accent">{item.discountLabel}</span>
      </span>
    );
  }
  return (
    <span aria-hidden="true" className="flex h-full w-full items-center justify-center bg-surface-soft">
      <Icon className="h-8 w-8 text-meta/50" strokeWidth={1.5} />
    </span>
  );
}

export function HappeningCard({ type, item }) {
  const { t, i18n } = useTranslation();
  const c = cardOf(type, item, t, i18n.language);
  const Icon = PLACEHOLDER_ICON[type];
  return (
    <WithModeration type={type} id={item.id} title={item.title} className="h-full">
    <Link to={c.to} className="flex h-full flex-col overflow-hidden rounded-card bg-white ring-1 ring-line transition-colors hover:ring-primary/30">
      <span className="relative block aspect-[16/9] shrink-0 bg-primary-light">
        {c.image?.url ? (
          <img src={cldUrl(c.image.url, { w: 368, h: 207 })} alt="" width={368} height={207} loading="lazy" decoding="async" className="h-full w-full object-cover" />
        ) : (
          <NoPhotoTop type={type} item={item} icon={Icon} lang={i18n.language} />
        )}
        <span className={`absolute left-2 top-2 rounded-full px-2.5 py-0.5 text-[clamp(0.75rem,3.1vw,0.8125rem)] font-semibold leading-5 shadow-sm ${BADGE[type]}`}>
          {t(`home.badge.${type}`)}
        </span>
      </span>
      <span className="flex flex-1 flex-col gap-1.5 p-3">
        <span className="line-clamp-2 text-ui-card text-heading">{item.title}</span>
        <span className="mt-auto flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-meta">
          {c.meta
            .filter((m) => m.text)
            .map(({ icon: MetaIcon, text }) => (
              <span key={text} className="inline-flex min-w-0 items-center gap-1">
                <MetaIcon className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <span className="truncate">{text}</span>
              </span>
            ))}
        </span>
      </span>
    </Link>
    </WithModeration>
  );
}

/** "What's Happening in Tenali": a sideways row of real events and offers (news is in Today in Tenali). Hidden when empty. */
/** With only offers in it (events lead Home), it is titled and linked as offers. */
export function HappeningSection({ items }) {
  const { t } = useTranslation();
  if (!items?.length) return null;
  return (
    <section aria-labelledby="home-happening-title" className="px-4">
      <SectionHeader
        id="home-happening-title"
        title={items.every((i) => i.type === 'offer') ? t('home.offersTitle') : t('home.bannerTitle')}
        to={items.every((i) => i.type === 'offer') ? '/offers' : '/discover'}
      />
      <ul className="no-scrollbar -mx-4 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 pb-3 pt-1">
        {items.map(({ type, item }) => (
          <li key={`${type}-${item.id}`} className="w-[clamp(10rem,42vw,11.5rem)] shrink-0 snap-start">
            <HappeningCard type={type} item={item} />
          </li>
        ))}
      </ul>
    </section>
  );
}
