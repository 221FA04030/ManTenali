import { useTranslation } from 'react-i18next';
import { Badge } from '../../../components/ui/Badge.jsx';
import { formatIsoDate, formatLocalTime } from '../../../lib/dates.js';
import { STATUS_TONE } from '../api.js';

/**
 * "Sat 30 Nov 2026 • 6:00 pm – 9:00 pm" from IST local strings returned by the API.
 * Multi-day: "30 Nov 2026 – 2 Dec 2026". All-day: dates only + "All day".
 */
export function EventWhen({ startLocal, endLocal, allDay }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const sd = startLocal.slice(0, 10);
  const ed = endLocal.slice(0, 10);
  const sameDay = sd === ed;
  if (allDay) {
    return (
      <span>
        {sameDay ? formatIsoDate(sd, lang) : `${formatIsoDate(sd, lang)} – ${formatIsoDate(ed, lang)}`} • {t('events.allDay')}
      </span>
    );
  }
  return (
    <span>
      {sameDay
        ? `${formatIsoDate(sd, lang)} • ${formatLocalTime(startLocal, lang)} – ${formatLocalTime(endLocal, lang)}`
        : `${formatIsoDate(sd, lang)}, ${formatLocalTime(startLocal, lang)} – ${formatIsoDate(ed, lang)}, ${formatLocalTime(endLocal, lang)}`}
    </span>
  );
}

/** A printed calendar leaf: weekday, the day in the serif, the month in the accent (IST date). */
export function DateBlock({ startLocal, muted = false, className = '' }) {
  const { i18n } = useTranslation();
  const [y, m, d] = startLocal.slice(0, 10).split('-').map(Number);
  const loc = i18n.language === 'te' ? 'te-IN' : 'en-IN';
  const date = new Date(Date.UTC(y, m - 1, d));
  const month = new Intl.DateTimeFormat(loc, { month: 'short', timeZone: 'UTC' }).format(date);
  const weekday = new Intl.DateTimeFormat(loc, { weekday: 'short', timeZone: 'UTC' }).format(date);
  return (
    <span
      className={`flex h-[76px] w-[62px] shrink-0 flex-col items-center overflow-hidden rounded-xl bg-white ring-1 ring-inset ${muted ? 'opacity-60 ring-line grayscale' : 'ring-line'} ${className}`}
    >
      <span className={`w-full py-0.5 text-center text-[10.5px] font-bold uppercase tracking-[0.1em] text-white ${muted ? 'bg-meta' : 'bg-primary-dark'}`}>{weekday}</span>
      <span className="mt-1 font-display text-[28px] font-semibold leading-none text-heading">{d}</span>
      <span className={`text-[11px] font-bold uppercase tracking-[0.12em] ${muted ? 'text-meta' : 'text-accent'}`}>{month}</span>
    </span>
  );
}

export function EventStatusBadge({ status }) {
  const { t } = useTranslation();
  return <Badge tone={STATUS_TONE[status] ?? 'gray'}>{t(`events.status.${status}`)}</Badge>;
}
