import { useEffect, useRef } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Home, ListChecks } from 'lucide-react';
import { usePageTitle } from '../../../lib/usePageTitle.js';
import { ErrorState } from '../../../components/ui/ErrorState.jsx';
import { PageLoader } from '../../../components/ui/GreenAppleLoader.jsx';
import { useMySubmission } from '../../marketplace/api.js';
import { SubmissionProgress, SubmissionStatusBadge } from '../components/SubmissionBits.jsx';
import { submissionPath } from '../status.js';

/** The big green tick: a circle that pops in, then the tick draws itself (still when motion is reduced). */
function SuccessTick() {
  return (
    <span className="mt-success-pop relative flex h-28 w-28 items-center justify-center rounded-full bg-primary shadow-[0_12px_32px_-8px_rgba(22,101,52,0.55)]">
      <span className="mt-success-halo absolute inset-0 rounded-full bg-primary/25" aria-hidden="true" />
      <svg viewBox="0 0 52 52" className="relative h-16 w-16" aria-hidden="true">
        <path className="mt-success-check" d="M14 27.5 L22.5 36 L39 18" fill="none" stroke="white" strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </span>
  );
}

/**
 * /marketplace/submitted/:id - shown right after the server saved a submission (the
 * form navigates here only from a successful save). The status and steps are read
 * back from the server, never assumed, so a refresh or a slow admin shows the truth.
 * Same screen for products, bike and car rentals, rooms / houses and hostels.
 */
export default function SubmissionSuccessPage() {
  const { id } = useParams();
  const { t } = useTranslation();
  usePageTitle(t('submissions.success.title'));
  const q = useMySubmission(id);
  const headingRef = useRef(null);
  const ready = Boolean(q.data);
  useEffect(() => {
    if (ready) headingRef.current?.focus();
  }, [ready]);

  if (q.isPending) return <PageLoader message={t('submissions.loadingOne')} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const sub = q.data;
  // Only something actually sent for review gets the tick (a draft was never submitted).
  if (sub.status === 'DRAFT') return <Navigate to={submissionPath(sub.id)} replace />;
  const reviewing = sub.status === 'UNDER_REVIEW';

  return (
    <div className="flex min-h-[100dvh] flex-col bg-gradient-to-b from-primary-light/70 via-surface-soft to-surface-soft px-4 pb-[max(env(safe-area-inset-bottom),24px)] pt-[max(env(safe-area-inset-top),40px)]">
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col items-center text-center">
        <SuccessTick />
        <h1 ref={headingRef} tabIndex={-1} className="mt-6 font-display text-[26px] font-bold leading-tight text-heading focus:outline-none">
          {t('submissions.success.title')}
        </h1>
        <p className="mt-2 text-[15px] leading-relaxed text-ink">{t('submissions.success.received')}</p>
        <p className="mt-1 line-clamp-2 text-sm font-semibold text-meta">“{sub.title}”</p>

        <section
          aria-live="polite"
          className={`mt-6 w-full rounded-2xl p-4 text-left ring-1 ${reviewing ? 'bg-amber-50 ring-amber-200' : 'bg-white ring-line'}`}
        >
          <SubmissionStatusBadge status={sub.status} size="lg" />
          {reviewing ? (
            <>
              <p className="mt-2 text-[17px] font-bold text-amber-950">{t('submissions.success.waiting')}</p>
              <p className="mt-1 text-sm leading-relaxed text-amber-950/80">{t('submissions.success.reviewBody')}</p>
            </>
          ) : (
            <p className="mt-2 text-sm leading-relaxed text-ink">{t(`submissions.explain.${sub.status}`)}</p>
          )}
        </section>

        <SubmissionProgress sub={sub} className="mt-5 w-full rounded-2xl bg-white p-4 text-left shadow-soft ring-1 ring-black/[0.05]" />

        <div className="mt-auto flex w-full flex-col gap-2.5 pt-8">
          <Link
            to={submissionPath(sub.id)}
            replace
            className="flex min-h-[52px] items-center justify-center gap-2 rounded-full bg-primary px-5 text-[16px] font-bold text-white shadow-lift transition-colors hover:bg-primary-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
          >
            <ListChecks className="h-5 w-5" aria-hidden="true" />
            {t('submissions.success.view')}
          </Link>
          <Link
            to="/"
            replace
            className="flex min-h-[52px] items-center justify-center gap-2 rounded-full bg-white px-5 text-[16px] font-bold text-primary ring-1 ring-line transition-colors hover:bg-primary-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <Home className="h-5 w-5" aria-hidden="true" />
            {t('submissions.success.home')}
          </Link>
        </div>
      </div>
    </div>
  );
}
