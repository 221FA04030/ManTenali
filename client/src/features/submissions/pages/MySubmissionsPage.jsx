import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ChevronRight, Inbox, Plus } from 'lucide-react';
import { PageHeader } from '../../../components/ui/Header.jsx';
import { ChipRow, chip } from '../../../components/ui/Chips.jsx';
import { EmptyState } from '../../../components/ui/EmptyState.jsx';
import { ErrorState } from '../../../components/ui/ErrorState.jsx';
import { ListSkeleton } from '../../../components/ui/Skeleton.jsx';
import { Button } from '../../../components/ui/Button.jsx';
import { formatDate } from '../../../lib/format.js';
import { cn } from '../../../lib/cn.js';
import { useMySubmissions } from '../../marketplace/api.js';
import { SubmissionStatusBadge, SubmissionThumb } from '../components/SubmissionBits.jsx';
import { CATEGORY_FILTERS, FILTERS, submissionPath } from '../status.js';

const SUMMARY = [
  { key: 'total', tone: 'text-heading', filter: 'all' },
  { key: 'underReview', tone: 'text-amber-700', filter: 'under_review' },
  { key: 'approved', tone: 'text-primary', filter: 'approved' },
  { key: 'rejected', tone: 'text-red-700', filter: 'rejected' },
];

/** One submission: photo, title, category, date, status and what it means. */
export function SubmissionCard({ sub }) {
  const { t, i18n } = useTranslation();
  return (
    <li className="min-w-0">
      <Link
        to={submissionPath(sub.id)}
        className="flex gap-3 rounded-2xl bg-white p-3 shadow-soft ring-1 ring-black/[0.05] transition-colors hover:bg-primary-light/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        <SubmissionThumb sub={sub} />
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="line-clamp-2 text-[15px] font-bold leading-snug text-heading">{sub.title}</span>
          <span className="text-[12.5px] text-meta">
            {t(`submissions.category.${sub.category}`)} · {formatDate(sub.submittedAt ?? sub.createdAt, i18n.language)}
          </span>
          <SubmissionStatusBadge status={sub.status} />
          <span className="line-clamp-2 text-[12.5px] leading-snug text-ink">{t(`submissions.explain.${sub.status}`)}</span>
          <span className="mt-0.5 inline-flex items-center gap-0.5 text-[13px] font-semibold text-primary">
            {t('submissions.viewDetails')}
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </span>
        </span>
      </Link>
    </li>
  );
}

/**
 * /profile/submissions - everything I posted for review (products, bike and car rentals,
 * rooms / houses, hostels) with its real review status, counts and filters.
 */
export default function MySubmissionsPage() {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const filter = FILTERS.some((f) => f.key === params.get('filter')) ? params.get('filter') : 'all';
  const category = CATEGORY_FILTERS.includes(params.get('category')) ? params.get('category') : undefined;
  const q = useMySubmissions(filter, category);
  const items = q.data?.pages.flatMap((p) => p.data) ?? [];
  const summary = q.data?.pages[0]?.meta?.summary;
  const setQuery = (f, c) => setParams({ ...(f !== 'all' ? { filter: f } : {}), ...(c ? { category: c } : {}) }, { replace: true });
  const setFilter = (key) => setQuery(key, category);
  const setCategory = (key) => setQuery(filter, key);

  return (
    <>
      <PageHeader title={t('submissions.title')} subtitle={t('submissions.subtitle')} />
      <div className="page-wide flex max-w-3xl flex-col gap-4 p-4 pb-10">
        <dl className="grid grid-cols-4 gap-2" aria-label={t('submissions.summary.label')}>
          {SUMMARY.map((s) => (
            <button
              key={s.key}
              type="button"
              onClick={() => setFilter(s.filter)}
              aria-pressed={filter === s.filter}
              className={cn(
                'flex flex-col items-center rounded-2xl bg-white px-1 py-3 text-center shadow-soft ring-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
                filter === s.filter ? 'ring-primary' : 'ring-black/[0.05]',
              )}
            >
              <dd className={cn('text-[22px] font-bold leading-none', s.tone)}>{summary ? summary[s.key] : '–'}</dd>
              <dt className="mt-1 text-[11.5px] font-semibold leading-tight text-meta">{t(`submissions.summary.${s.key}`)}</dt>
            </button>
          ))}
        </dl>

        <ChipRow label={t('submissions.filterLabel')}>
          {FILTERS.map((f) => (
            <button key={f.key} type="button" aria-pressed={filter === f.key} className={chip(filter === f.key)} onClick={() => setFilter(f.key)}>
              {t(`submissions.filters.${f.key}`)}
              {summary && !category && <span className="text-xs opacity-80">{summary[f.count]}</span>}
            </button>
          ))}
        </ChipRow>
        <ChipRow label={t('submissions.categoryFilterLabel')}>
          <button type="button" aria-pressed={!category} className={chip(!category)} onClick={() => setCategory(undefined)}>
            {t('submissions.categoryFilters.any')}
          </button>
          {CATEGORY_FILTERS.map((c) => (
            <button key={c} type="button" aria-pressed={category === c} className={chip(category === c)} onClick={() => setCategory(c)}>
              {t(`submissions.categoryFilters.${c}`)}
            </button>
          ))}
        </ChipRow>

        {q.isPending ? (
          <ListSkeleton rows={3} />
        ) : q.isError ? (
          <ErrorState error={q.error} onRetry={() => q.refetch()} />
        ) : items.length === 0 ? (
          <EmptyState
            icon={Inbox}
            title={t(filter === 'all' && !category ? 'submissions.empty.all' : 'submissions.empty.filtered')}
            body={t('submissions.empty.body')}
            action={
              <Link to="/marketplace/create" className="inline-flex min-h-tap items-center gap-1.5 font-semibold text-primary hover:underline">
                <Plus className="h-4 w-4" aria-hidden="true" />
                {t('market.postAd')}
              </Link>
            }
          />
        ) : (
          <>
            <ul className="grid gap-3 md:grid-cols-2">
              {items.map((sub) => (
                <SubmissionCard key={sub.id} sub={sub} />
              ))}
            </ul>
            {q.hasNextPage && (
              <Button variant="secondary" fullWidth loading={q.isFetchingNextPage} onClick={() => q.fetchNextPage()}>
                {t('submissions.loadMore')}
              </Button>
            )}
          </>
        )}
      </div>
    </>
  );
}
