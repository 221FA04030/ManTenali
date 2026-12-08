import { useTranslation } from 'react-i18next';
import { Briefcase } from 'lucide-react';
import { ListHeader } from '../../../components/ui/Header.jsx';
import { ResultBar } from '../../../components/ui/ResultBar.jsx';
import { ListSkeleton } from '../../../components/ui/Skeleton.jsx';
import { EmptyState } from '../../../components/ui/EmptyState.jsx';
import { ErrorState } from '../../../components/ui/ErrorState.jsx';
import { Button } from '../../../components/ui/Button.jsx';
import { NewsCard } from '../components/NewsCard.jsx';
import { useNewsList } from '../api.js';

/**
 * /news - Opportunities ("Careers"): internships, placements, hackathons and workshops, pinned
 * first, newest next. Campus News and Notices were removed (December 2026), so this is the only
 * kind left: older links such as /news?type=announcement open this list too.
 */
const PARAMS = { type: 'opportunity' };

export default function NewsListPage() {
  const { t } = useTranslation();
  const query = useNewsList(PARAMS);
  const items = query.data?.pages.flatMap((pg) => pg.data) ?? [];
  const total = query.data?.pages[0]?.meta?.total ?? 0;

  return (
    <>
      <ListHeader title={t('tiles.opportunities')} subtitle={t('explore.opportunities.subtitle')} photo="campus-innovation" />
      <div className="page-wide flex flex-col gap-3 px-4 pb-4 pt-3">
        <ResultBar count={total} loading={query.isPending || query.isError} />

        {query.isPending ? (
          <ListSkeleton rows={4} />
        ) : query.isError ? (
          <ErrorState error={query.error} onRetry={() => query.refetch()} />
        ) : items.length === 0 ? (
          <EmptyState icon={Briefcase} title={t('feature.news.emptyTitle')} body={t('news.emptyBody')} />
        ) : (
          <>
            <ul className="flex flex-col gap-3 md:grid md:grid-cols-2 md:gap-4">
              {items.map((n) => (
                <li key={n.id} className="min-w-0">
                  <NewsCard item={n} row />
                </li>
              ))}
            </ul>
            {query.hasNextPage && (
              <Button variant="secondary" onClick={() => query.fetchNextPage()} loading={query.isFetchingNextPage} loadingText={t('loading.loadingMore')} fullWidth>
                {t('common.loadMore')}
              </Button>
            )}
          </>
        )}
      </div>
    </>
  );
}
