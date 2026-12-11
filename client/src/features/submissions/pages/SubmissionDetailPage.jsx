import { Link, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ExternalLink, MapPin, MessageSquareWarning, XCircle } from 'lucide-react';
import { PageHeader } from '../../../components/ui/Header.jsx';
import { ErrorState } from '../../../components/ui/ErrorState.jsx';
import { PageLoader } from '../../../components/ui/GreenAppleLoader.jsx';
import { formatDateTime, formatDate } from '../../../lib/format.js';
import { useListing, useMarketCategories, useMySubmission } from '../../marketplace/api.js';
import { SellerActions } from '../../marketplace/components/SellerActions.jsx';
import { findCategory, nameOf, priceLabel } from '../../marketplace/marketUtils.js';
import { SubmissionProgress, SubmissionStatusBadge, SubmissionThumb } from '../components/SubmissionBits.jsx';

const card = 'rounded-2xl bg-white p-4 shadow-soft ring-1 ring-black/[0.05]';

/** What the person is expected to do next, per status (null: nothing to do). */
const NEXT_STEP = {
  DRAFT: 'submissions.next.DRAFT',
  UNDER_REVIEW: 'submissions.next.UNDER_REVIEW',
  CHANGES_REQUESTED: 'submissions.next.CHANGES_REQUESTED',
  REJECTED: 'submissions.next.REJECTED',
  EXPIRED: 'submissions.next.EXPIRED',
  TAKEN_DOWN: 'submissions.next.TAKEN_DOWN',
};

/**
 * /profile/submissions/:id - one of my submissions: status and what it means, the admin's
 * feedback, the review steps, dates, the listing itself and what I can do with it.
 */
export default function SubmissionDetailPage() {
  const { id } = useParams();
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const q = useMySubmission(id);
  const listing = useListing(id); // the full ad (owners see it in any state)
  const categories = useMarketCategories();

  if (q.isPending) return <PageLoader message={t('submissions.loadingOne')} />;
  if (q.isError) {
    return (
      <>
        <PageHeader title={t('submissions.detailTitle')} />
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      </>
    );
  }
  const sub = q.data;
  const l = listing.data;
  const cat = findCategory(categories.data, sub.marketCategory);
  const sc = cat?.subcategories.find((x) => x.key === sub.subcategory);
  const feedbackTone = sub.status === 'REJECTED' ? 'bg-red-50 text-red-900 ring-red-200' : 'bg-orange-50 text-orange-950 ring-orange-200';
  const FeedbackIcon = sub.status === 'REJECTED' ? XCircle : MessageSquareWarning;
  const dates = [
    ['created', sub.createdAt],
    ['submitted', sub.submittedAt],
    ['reviewed', sub.reviewedAt],
    ['published', sub.publishedAt],
    [sub.status === 'EXPIRED' ? 'expired' : 'liveUntil', sub.status === 'PUBLISHED' || sub.status === 'EXPIRED' ? sub.expiresAt : null],
    ['closed', sub.closedAt],
    ['lastChange', sub.statusChangedAt],
  ].filter(([, v]) => v);

  return (
    <>
      <PageHeader title={t('submissions.detailTitle')} />
      <div className="page-wide flex max-w-2xl flex-col gap-4 p-4 pb-10">
        <section className={`${card} flex gap-3`}>
          <SubmissionThumb sub={sub} size={88} />
          <div className="flex min-w-0 flex-col gap-1">
            <h2 className="line-clamp-3 text-[17px] font-bold leading-snug text-heading">{sub.title}</h2>
            <p className="text-[13px] text-meta">
              {t(`submissions.category.${sub.category}`)}
              {cat && sc ? ` · ${nameOf(cat, lang)} › ${nameOf(sc, lang)}` : ''}
            </p>
            {l && <p className="text-[15px] font-semibold text-heading">{priceLabel(l, t, lang)}</p>}
          </div>
        </section>

        <section className={card} aria-labelledby="sub-status">
          <h3 id="sub-status" className="mb-2 text-[13px] font-semibold text-meta">
            {t('submissions.currentStatus')}
          </h3>
          <SubmissionStatusBadge status={sub.status} size="lg" />
          <p className="mt-2 text-[15px] leading-relaxed text-ink">{t(`submissions.explain.${sub.status}`)}</p>
          {sub.adminFeedback && (
            <div className={`mt-3 flex gap-2 rounded-xl p-3 text-sm ring-1 ${feedbackTone}`}>
              <FeedbackIcon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <p>
                <strong className="block">{t(sub.status === 'REJECTED' ? 'submissions.feedback.reason' : 'submissions.feedback.changes')}</strong>
                <span className="whitespace-pre-line">{sub.adminFeedback}</span>
              </p>
            </div>
          )}
          {NEXT_STEP[sub.status] && <p className="mt-3 rounded-xl bg-surface-soft p-3 text-sm text-heading">{t(NEXT_STEP[sub.status])}</p>}
          {sub.published && (
            <Link to={`/marketplace/listing/${sub.id}`} className="mt-3 inline-flex min-h-tap items-center gap-1.5 text-sm font-semibold text-primary hover:underline">
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
              {t('submissions.viewPublic')}
            </Link>
          )}
        </section>

        <section className={card} aria-labelledby="sub-steps">
          <h3 id="sub-steps" className="mb-3 text-[13px] font-semibold text-meta">
            {t('submissions.steps.label')}
          </h3>
          <SubmissionProgress sub={sub} />
        </section>

        <section className={card} aria-labelledby="sub-dates">
          <h3 id="sub-dates" className="mb-2 text-[13px] font-semibold text-meta">
            {t('submissions.datesTitle')}
          </h3>
          <dl className="grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
            {dates.map(([k, v]) => (
              <div key={k}>
                <dt className="text-xs text-meta">{t(`submissions.dates.${k}`)}</dt>
                <dd className="font-semibold text-heading">{k === 'liveUntil' || k === 'expired' ? formatDate(v, lang) : formatDateTime(v, lang)}</dd>
              </div>
            ))}
          </dl>
        </section>

        {l && (
          <section className={card} aria-labelledby="sub-listing">
            <h3 id="sub-listing" className="mb-2 text-[13px] font-semibold text-meta">
              {t('submissions.listingTitle')}
            </h3>
            {l.images?.length > 1 && (
              <ul className="-mx-1 mb-3 flex gap-2 overflow-x-auto px-1 pb-1">
                {l.images.map((img) => (
                  <li key={img.publicId ?? img.url} className="shrink-0">
                    <SubmissionThumb sub={{ category: sub.category, image: img }} size={72} />
                  </li>
                ))}
              </ul>
            )}
            <p className="whitespace-pre-line text-[15px] leading-relaxed text-ink">{l.description}</p>
            {l.location?.area && (
              <p className="mt-3 flex items-center gap-1.5 text-sm text-meta">
                <MapPin className="h-4 w-4" aria-hidden="true" />
                {[l.location.line, l.location.area, l.location.city].filter(Boolean).join(', ')}
              </p>
            )}
          </section>
        )}
        {listing.isError && <ErrorState error={listing.error} onRetry={() => listing.refetch()} />}

        {l?.isMine && <SellerActions listing={l} />}
      </div>
    </>
  );
}
