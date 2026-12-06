import { Link } from 'react-router-dom';
import { Clock, Pin } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { SampleBadge } from '../../../components/ui/Badge.jsx';
import { categoryName } from '../../categories/api.js';
import { formatRelative } from '../../../lib/format.js';
import { NewsTypeLabel, formatUntil } from './NewsBits.jsx';
import { useAdminPermissions } from '../../moderation/useAdminPermissions.js';
import { WithModeration } from '../../moderation/components/AdminModerationMenu.jsx';

/**
 * News card, read top to bottom like a notice board entry: what kind of notice
 * (coloured type, category, pinned), the headline, two lines of summary, until
 * when it applies (the part people act on, so it stands out), then who said it
 * and when. `row` is the News page's larger entry; the compact one is for search.
 */
export function NewsCard({ item: n, row = false }) {
  const { t, i18n } = useTranslation();
  const { canModerate } = useAdminPermissions();
  return (
    <WithModeration type="news" id={n.id} title={n.title}>
      <Link
        to={`/news/${n.slug}`}
        className={
          row
            ? 'group flex h-full flex-col gap-1.5 rounded-card bg-white p-4 ring-1 ring-line transition-colors hover:ring-primary/40'
            : 'group flex flex-col gap-1 rounded-card bg-white p-3 ring-1 ring-line transition-colors hover:ring-primary/30'
        }
      >
        <span className={`flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] ${canModerate ? 'pr-9' : ''}`}>
          <NewsTypeLabel type={n.type} />
          {n.category && <span className="text-meta">{categoryName(n.category, i18n.language)}</span>}
          {n.isPinned && (
            <span className="inline-flex items-center gap-1 font-semibold text-primary">
              <Pin className="h-3.5 w-3.5" aria-hidden="true" />
              {t('news.pinned')}
            </span>
          )}
          {n.isSeed && <SampleBadge />}
        </span>
        <span
          className={
            row
              ? 'font-display text-[18px] font-bold leading-[1.25] tracking-[-0.01em] text-heading group-hover:text-primary-dark'
              : 'line-clamp-2 font-display text-[16px] font-bold leading-snug text-heading'
          }
        >
          {n.title}
        </span>
        <span className="line-clamp-2 text-[14.5px] leading-snug text-ink-muted">{n.summary}</span>
        {n.validUntilLocal && (
          <span className="mt-0.5 flex items-center gap-1.5 text-[13.5px] font-semibold text-accent">
            <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
            {t('news.until', { time: formatUntil(n.validUntilLocal, i18n.language) })}
          </span>
        )}
        <span className="mt-0.5 text-[13px] text-meta">
          <span>{t('news.source', { name: n.sourceName })}</span>
          {n.publishedAt && <span>, {formatRelative(n.publishedAt, i18n.language)}</span>}
        </span>
      </Link>
    </WithModeration>
  );
}
