import { Link } from 'react-router-dom';
import { Clock, Pin } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Badge, SampleBadge } from '../../../components/ui/Badge.jsx';
import { categoryName } from '../../categories/api.js';
import { NewsMeta, NewsTypeBadge, NewsTypeIcon, formatUntil } from './NewsBits.jsx';
import { useAdminPermissions } from '../../moderation/useAdminPermissions.js';
import { WithModeration } from '../../moderation/components/AdminModerationMenu.jsx';

/**
 * News card: type icon, badges, title, summary, "until" time, source and times.
 * `row` is the News page's newspaper-style row (serif headline, divider, no box).
 */
export function NewsCard({ item: n, row = false }) {
  const { t, i18n } = useTranslation();
  const { canModerate } = useAdminPermissions();
  return (
    <WithModeration type="news" id={n.id} title={n.title}>
    <Link
      to={`/news/${n.slug}`}
      className={row ? 'group flex h-full gap-3 rounded-card bg-white shadow-card ring-1 ring-line p-4 transition-colors hover:ring-primary/40' : 'flex gap-3 rounded-card bg-white p-3 ring-1 ring-line transition-colors hover:ring-primary/30'}
    >
      <NewsTypeIcon type={n.type} />
      <span className={`flex min-w-0 flex-1 flex-col gap-1 ${canModerate ? 'pr-9' : ''}`}>
        <span className="flex flex-wrap gap-1.5">
          {n.isPinned && (
            <Badge tone="solid" icon={Pin}>
              {t('news.pinned')}
            </Badge>
          )}
          <NewsTypeBadge type={n.type} />
          {n.category && <Badge tone="gray">{categoryName(n.category, i18n.language)}</Badge>}
          {n.isSeed && <SampleBadge />}
        </span>
        <span className={row ? 'font-display text-[18px] font-bold leading-[1.25] text-heading group-hover:text-primary-dark' : 'line-clamp-2 font-bold leading-snug'}>{n.title}</span>
        <span className={row ? 'line-clamp-3 text-[14.5px] leading-snug text-ink-muted' : 'line-clamp-2 text-[14px] text-ink-muted'}>{n.summary}</span>
        {n.validUntilLocal && (
          <span className="flex items-center gap-1 text-[13px] font-medium text-ink">
            <Clock className="h-3.5 w-3.5 shrink-0 text-brand-700" aria-hidden="true" />
            {t('news.until', { time: formatUntil(n.validUntilLocal, i18n.language) })}
          </span>
        )}
        <NewsMeta item={n} />
      </span>
    </Link>
    </WithModeration>
  );
}
