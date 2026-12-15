import { Link } from 'react-router-dom';
import { Clock, MapPin, Megaphone, Phone, Store } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Badge, SampleBadge } from '../../../components/ui/Badge.jsx';
import { categoryName } from '../../categories/api.js';
import { cldUrl } from '../../../lib/cloudinary.js';
import { AdValidity, DateBlock, EventWhen, KindBadge } from './EventBits.jsx';
import { useAdminPermissions } from '../../moderation/useAdminPermissions.js';
import { WithModeration } from '../../moderation/components/AdminModerationMenu.jsx';

/** An ad's leading tile: its image, or a megaphone on the ad colour (never a calendar leaf: ads have no event date). */
function AdTile({ ad }) {
  if (ad.bannerImage) {
    return (
      <img
        src={cldUrl(ad.bannerImage.url, { w: 192, h: 192 })}
        alt=""
        width={62}
        height={76}
        loading="lazy"
        decoding="async"
        className={`h-[76px] w-[62px] shrink-0 rounded-xl object-cover ${ad.isExpired || ad.isCancelled ? 'opacity-60 grayscale' : ''}`}
      />
    );
  }
  return (
    <span aria-hidden="true" className="flex h-[76px] w-[62px] shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700 ring-1 ring-inset ring-amber-200">
      <Megaphone className="h-7 w-7" strokeWidth={1.75} />
    </span>
  );
}

/** Advertisement card: "Ad" label, category, business, validity (never event dates), contact number. */
function AdCard({ ad: a }) {
  const { t } = useTranslation();
  const { canModerate } = useAdminPermissions();
  const muted = a.isExpired || a.isCancelled;
  return (
    <WithModeration type="event" id={a.id} title={a.title}>
      <Link
        to={`/events/${a.slug}`}
        data-kind="ad"
        className="flex gap-3 rounded-card bg-white p-3 ring-1 ring-amber-200 transition-colors hover:ring-amber-400"
      >
        <AdTile ad={a} />
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className={`flex flex-wrap gap-1.5 ${canModerate ? 'pr-9' : ''}`}>
            <KindBadge kind="ad" />
            {a.isExpired && <Badge tone="gray">{t('ads.expired')}</Badge>}
            {a.isCancelled && <Badge tone="red">{t('events.cancelled')}</Badge>}
            {a.adCategory && <Badge tone="gray">{t(`ads.categories.${a.adCategory}`)}</Badge>}
            {a.isSeed && <SampleBadge />}
          </span>
          <span className={`line-clamp-2 font-display text-[17px] font-bold leading-tight ${muted ? 'text-ink-muted' : 'text-heading'}`}>{a.title}</span>
          <span className="flex min-w-0 items-center gap-1 text-[13px] text-ink-muted">
            <Store className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">{a.businessName}</span>
          </span>
          <span className="flex items-start gap-1 text-[13px] text-ink-muted">
            <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <AdValidity validFrom={a.validFrom} validTo={a.validTo} isExpired={a.isExpired} />
          </span>
          {a.contactPhone && !muted && (
            <span className="flex items-center gap-1 text-[13px] text-ink-muted">
              <Phone className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {a.contactPhone}
            </span>
          )}
        </span>
      </Link>
    </WithModeration>
  );
}

/** Events & Ads card: an ad gets the ad card; an event the date block, title, time, venue, category, banner. */
export function EventCard({ event }) {
  if (event.kind === 'ad') return <AdCard ad={event} />;
  return <EventOnlyCard event={event} />;
}

function EventOnlyCard({ event: e }) {
  const { t, i18n } = useTranslation();
  const { canModerate } = useAdminPermissions();
  return (
    <WithModeration type="event" id={e.id} title={e.title}>
    <Link
      to={`/events/${e.slug}`}
      data-kind="event"
      className="flex gap-3 rounded-card bg-white p-3 ring-1 ring-line transition-colors hover:ring-primary/30"
    >
      <DateBlock startLocal={e.startLocal} muted={e.isCancelled} />
      <span className={`flex min-w-0 flex-1 flex-col gap-1 ${canModerate && !e.bannerImage ? 'pr-9' : ''}`}>
        <span className={`flex flex-wrap gap-1.5 ${canModerate ? 'pr-9' : ''}`}>
          <KindBadge kind="event" />
          {e.isCancelled && <Badge tone="red">{t('events.cancelled')}</Badge>}
          {e.category && <Badge tone="gray">{categoryName(e.category, i18n.language)}</Badge>}
          {e.isSeed && <SampleBadge />}
        </span>
        <span className={`line-clamp-2 font-display text-[17px] font-bold leading-tight ${e.isCancelled ? 'text-ink-muted line-through' : 'text-heading'}`}>{e.title}</span>
        <span className="flex items-start gap-1 text-[13px] text-ink-muted">
          <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <EventWhen startLocal={e.startLocal} endLocal={e.endLocal} allDay={e.allDay} />
        </span>
        <span className="flex min-w-0 items-center gap-1 text-[13px] text-ink-muted">
          <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate">{[e.venue.name, e.venue.area].join(', ')}</span>
        </span>
      </span>
      {e.bannerImage && (
        <img
          src={cldUrl(e.bannerImage.url, { w: 192, h: 192 })}
          alt=""
          width={88}
          height={88}
          loading="lazy"
          decoding="async"
          className={`h-[88px] w-[88px] shrink-0 self-center rounded-2xl object-cover ${e.isCancelled ? 'opacity-60 grayscale' : ''}`}
        />
      )}
    </Link>
    </WithModeration>
  );
}
