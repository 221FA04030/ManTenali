import { useParams } from 'react-router-dom';
import { AdminModerationMenu, useLeaveAfterDelete } from '../../moderation/components/AdminModerationMenu.jsx';
import { useTranslation } from 'react-i18next';
import { Clock, ExternalLink, Newspaper, Pin } from 'lucide-react';
import { PageHeader } from '../../../components/ui/Header.jsx';
import { Badge, SampleBadge } from '../../../components/ui/Badge.jsx';
import { Skeleton, ListSkeleton } from '../../../components/ui/Skeleton.jsx';
import { ErrorState } from '../../../components/ui/ErrorState.jsx';
import { EmptyState } from '../../../components/ui/EmptyState.jsx';
import { cldUrl } from '../../../lib/cloudinary.js';
import { categoryName } from '../../categories/api.js';
import { useNewsItem, useNewsList } from '../api.js';
import { NewsCard } from '../components/NewsCard.jsx';
import { NewsMeta, NewsStatusBadge, NewsTypeBadge, formatUntil } from '../components/NewsBits.jsx';
import { useTrackOnce } from '../../../lib/analytics.js';
import { ItemActions } from '../../engagement/ItemActions.jsx';
import { SmartImage } from '../../../components/ui/SmartImage.jsx';

/** /news/:slug - full item with source, published and updated times (FR-NEWS-2). */
export default function NewsDetailPage() {
  const { slug } = useParams();
  const { t, i18n } = useTranslation();
  const { data: n, isPending, isError, error, refetch } = useNewsItem(slug);
  const leave = useLeaveAfterDelete('/news');
  useTrackOnce('view', 'news', n && !n.status ? n.id : undefined);

  if (isPending) {
    return (
      <>
        <PageHeader title={t('tiles.opportunities')} />
        <div className="flex flex-col gap-3 p-4">
          <Skeleton className="aspect-video w-full rounded-card" />
          <ListSkeleton rows={2} />
        </div>
      </>
    );
  }
  if (isError) {
    return (
      <>
        <PageHeader title={t('tiles.opportunities')} />
        <div className="p-4">
          {error?.status === 404 ? (
            <EmptyState icon={Newspaper} title={t('news.notFound')} body={t('news.notFoundBody')} />
          ) : (
            <ErrorState error={error} onRetry={refetch} />
          )}
        </div>
      </>
    );
  }

  return (
    <>
      <PageHeader title={t('tiles.opportunities')} />
      <article className="flex flex-col gap-4 p-4">
        {n.status && n.status !== 'published' && (
          <p className="flex items-center gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
            <NewsStatusBadge status={n.status} /> {t('news.adminPreview')}
          </p>
        )}
        {n.isExpired && (
          <div role="status" className="rounded-card bg-gray-100 p-4 text-gray-800 ring-1 ring-gray-200">
            <p className="font-bold">{t('news.expiredTitle')}</p>
            <p className="mt-1 text-sm">{t('news.expiredBody', { time: formatUntil(n.validUntilLocal, i18n.language) })}</p>
          </div>
        )}
        {/* Editorial order: kicker, headline, standfirst, byline, picture, story. */}
        <header className="flex flex-col gap-3 rounded-card bg-white p-4 shadow-card ring-1 ring-line sm:p-5">
          <div className="flex flex-wrap gap-1.5">
            {n.isPinned && (
              <Badge tone="solid" icon={Pin}>
                {t('news.pinned')}
              </Badge>
            )}
            <NewsTypeBadge type={n.type} />
            {n.category && <Badge tone="gray">{categoryName(n.category, i18n.language)}</Badge>}
            {n.isSeed && <SampleBadge />}
          </div>
          <div className="flex items-start gap-1">
            <h2 className="min-w-0 flex-1 text-balance font-display text-[28px] font-extrabold leading-[1.12] tracking-[-0.015em] text-heading sm:text-[34px]">
              {n.title}
            </h2>
            <AdminModerationMenu type="news" id={n.id} title={n.title} onDone={leave} className="-mr-2 -mt-1" />
          </div>
          {n.summary && <p className="text-[17.5px] leading-[1.5] text-ink-muted">{n.summary}</p>}
          <NewsMeta item={n} detailed className="border-t border-line pt-2.5" />
        </header>

        {n.validUntilLocal && !n.isExpired && (
          <p className="flex items-start gap-2.5 rounded-xl bg-primary-light p-3 text-[15px] text-heading">
            <Clock className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            <span>
              {t('news.until', { time: formatUntil(n.validUntilLocal, i18n.language) })}
              <span className="block text-xs text-ink-soft">{t('events.istNote')}</span>
            </span>
          </p>
        )}

        {n.coverImage && (
          <figure className="overflow-hidden rounded-card ring-1 ring-line">
            <SmartImage src={cldUrl(n.coverImage.url, { w: 960, h: 540 })} width={960} height={540} priority className="aspect-video w-full object-cover" />
            {n.sourceName && <figcaption className="bg-white px-4 py-2 text-[12px] text-ink-soft">{n.sourceName}</figcaption>}
          </figure>
        )}

        {n.body && (
          // Plain text only (never HTML). Blank lines start a new paragraph; single breaks are kept.
          <div className="flex flex-col gap-4 rounded-card bg-white p-4 font-serif text-[17.5px] leading-[1.75] text-ink shadow-card ring-1 ring-line sm:p-6">
            {n.body
              .split(/\n\s*\n/)
              .map((para) => para.trim())
              .filter(Boolean)
              .map((para, i) => (
                <p key={i} className="whitespace-pre-line">
                  {para}
                </p>
              ))}
          </div>
        )}

        {n.sourceUrl && (
          <a
            href={n.sourceUrl}
            target="_blank"
            rel="noopener noreferrer nofollow"
            className="inline-flex min-h-tap items-center gap-1.5 self-start text-sm font-semibold text-primary hover:underline"
          >
            <ExternalLink className="h-4 w-4" aria-hidden="true" /> {t('news.openSource')}
          </a>
        )}

        {!n.status && <ItemActions targetType="news" targetId={n.id} title={n.title} canSave={false} />}

        {!n.status && <RelatedNews current={n} />}
      </article>
    </>
  );
}

/** A few more notices of the same kind (or the latest), excluding this one. */
function RelatedNews({ current }) {
  const { t } = useTranslation();
  const same = useNewsList({ type: current.type });
  const items = (same.data?.pages[0]?.data ?? []).filter((x) => x.id !== current.id).slice(0, 3);
  if (!items.length) return null;
  return (
    <section aria-labelledby="news-related" className="mt-2 flex flex-col gap-3">
      <h2 id="news-related" className="text-[13px] font-semibold text-primary">
        {t('news.related')}
      </h2>
      <ul className="flex flex-col gap-3">
        {items.map((x) => (
          <li key={x.id}>
            <NewsCard item={x} row />
          </li>
        ))}
      </ul>
    </section>
  );
}
