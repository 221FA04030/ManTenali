import { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { MessagesSquare, PenLine } from 'lucide-react';
import { ListHeader } from '../../../components/ui/Header.jsx';
import { ChipRow } from '../../../components/ui/Chips.jsx';
import { ListSkeleton } from '../../../components/ui/Skeleton.jsx';
import { EmptyState } from '../../../components/ui/EmptyState.jsx';
import { ErrorState } from '../../../components/ui/ErrorState.jsx';
import { Button } from '../../../components/ui/Button.jsx';
import { LocationBar } from '../../../components/ui/LocationBar.jsx';
import { useLocationContext } from '../../../app/providers/LocationProvider.jsx';
import { chip } from '../../businesses/components/BusinessFilters.jsx';
import { PostCard } from '../components/PostCard.jsx';
import { POST_KINDS, usePostFeed } from '../api.js';

/** /community - local recommendations, questions and updates, newest first. */
export default function CommunityPage() {
  const { t } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const rawKind = searchParams.get('kind');
  const kind = POST_KINDS.some((k) => k.key === rawKind) ? rawKind : undefined;
  // The place chosen anywhere in the app filters the feed too (posts carry an optional area).
  const { area, setArea } = useLocationContext();
  const params = useMemo(() => ({ ...(kind ? { kind } : {}), ...(area ? { area } : {}) }), [kind, area]);
  const query = usePostFeed(params);
  const items = query.data?.pages.flatMap((pg) => pg.data) ?? [];

  const setKind = (value) => {
    const next = new URLSearchParams(searchParams);
    if (value) next.set('kind', value);
    else next.delete('kind');
    setSearchParams(next, { replace: true });
  };

  return (
    <>
      <ListHeader title={t('pages.community')} subtitle={t('feature.community.subtitle')} photo="community">
        <LocationBar nearMe={false} />
      </ListHeader>
      <div className="page-wide flex flex-col gap-3 px-4 pb-4 pt-3">
        <Link
          to="/community/new"
          className="flex min-h-[48px] items-center gap-3 rounded-full border border-line bg-surface-soft py-1 pl-4 pr-1 text-[14px] text-meta transition-colors hover:border-primary/40"
        >
          <PenLine className="h-5 w-5 text-brand-700" aria-hidden="true" />
          <span className="min-w-0 flex-1 truncate">{t('community.prompt')}</span>
          <span className="rounded-full bg-brand-700 px-3 py-1.5 text-sm font-semibold text-white">{t('community.write')}</span>
        </Link>
        <ChipRow label={t('community.kindLabel')}>
          <button type="button" className={chip(!kind)} aria-pressed={!kind} onClick={() => setKind(undefined)}>
            {t('community.all')}
          </button>
          {POST_KINDS.map(({ key, icon: Icon }) => (
            <button key={key} type="button" className={`${chip(kind === key)} gap-1.5`} aria-pressed={kind === key} onClick={() => setKind(key)}>
              <Icon className="h-4 w-4" aria-hidden="true" />
              {t(`community.kindsPlural.${key}`)}
            </button>
          ))}
        </ChipRow>
        {query.isPending ? (
          <ListSkeleton rows={3} />
        ) : query.isError ? (
          <ErrorState error={query.error} onRetry={() => query.refetch()} />
        ) : items.length === 0 ? (
          <EmptyState
            icon={MessagesSquare}
            title={kind || area ? t('community.emptyTitle') : t('feature.community.emptyTitle')}
            body={area ? t('community.emptyAreaBody', { area }) : t('community.emptyBody')}
            action={
              area ? (
                <Button variant="secondary" onClick={() => setArea('')}>
                  {t('community.showAllTenali')}
                </Button>
              ) : undefined
            }
          />
        ) : (
          <>
            <h2 className="sr-only">{t('community.latest')}</h2>
            <ul className="-mt-1 divide-y divide-line md:grid md:grid-cols-2 md:gap-x-8 md:divide-y-0">
              {items.map((p) => (
                <li key={p.id} className="min-w-0 md:border-b md:border-line">
                  <PostCard post={p} flat />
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
