import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Info } from 'lucide-react';
import { PageHeader } from '../../../components/ui/Header.jsx';
import { useToast } from '../../../components/ui/Toast.jsx';
import { errorMessageKey } from '../../../lib/apiClient.js';
import { BusinessForm } from '../../businesses/components/BusinessForm.jsx';
import { businessesApi, useBusinessMutation } from '../../businesses/api.js';

/** One id per visit to this form: a retried or double-clicked submit returns the listing already saved. */
const newSubmissionKey = () =>
  globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;

/**
 * /manage/new - "Add your business": any signed-in user adds a listing. Published
 * listings go live at once (no admin approval); the server refuses duplicates.
 */
export default function AddBusinessPage() {
  const { t } = useTranslation();
  const toast = useToast();
  const navigate = useNavigate();
  const [serverErrors, setServerErrors] = useState({});
  const [submissionKey] = useState(newSubmissionKey);
  const [duplicate, setDuplicate] = useState(null); // { kind, existing }
  // ?category=food: from Food & Drinks, with the Food main category chosen.
  const [params] = useSearchParams();
  const presetMainSlug = params.get('category') === 'food' ? 'food-dining' : undefined;

  const mutation = useBusinessMutation(({ body, submit }) => businessesApi.submit({ ...body, submit, submissionKey }), {
    onSuccess: (b) => {
      if (b.status === 'published') toast.success(t('toasts.businessSent.title'), { description: t('toasts.businessSent.desc') });
      else toast.success(t('toasts.businessDraft.title'), { description: t('toasts.businessDraft.desc') });
      navigate('/manage', { replace: true });
    },
    onError: (err) => {
      const dup = Array.isArray(err.details) ? err.details.find((d) => d?.duplicate) : null;
      if (dup) {
        setServerErrors({ name: t(`submit.duplicate.${dup.duplicate}`) });
        setDuplicate({ kind: dup.duplicate, existing: dup.existing ?? null });
        toast.error(t(`submit.duplicate.${dup.duplicate}`));
        return;
      }
      setDuplicate(null);
      setServerErrors(err.fieldErrors ?? {});
      toast.error(t('toasts.businessFailed'), { description: err.status === 409 ? err.message : t(errorMessageKey(err)) });
    },
  });

  return (
    <>
      <PageHeader title={t('submit.addYourBusiness')} />
      <div className="flex flex-col gap-4 p-4">
        <div className="flex gap-3 rounded-card bg-brand-50 p-4 text-sm text-ink-muted ring-1 ring-line">
          <Info className="h-5 w-5 shrink-0 text-brand-700" aria-hidden="true" />
          <p>{t('submit.intro')}</p>
        </div>
        {duplicate && (
          <div role="alert" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900 ring-1 ring-amber-100">
            <p className="font-semibold">{t(`submit.duplicate.${duplicate.kind}`)}</p>
            {duplicate.existing && (
              <Link
                to={duplicate.existing.status === 'published' ? `/businesses/${duplicate.existing.slug}` : `/manage/businesses/${duplicate.existing.id}`}
                className="mt-1 inline-flex min-h-tap items-center font-semibold text-brand-700 underline"
              >
                {t('submit.duplicate.view')}
              </Link>
            )}
          </div>
        )}
        <BusinessForm
          mode="submission"
          canSubmitForReview
          presetMainSlug={presetMainSlug}
          onSubmit={(body, { submit }) => mutation.mutate({ body, submit })}
          submitting={mutation.isPending}
          serverErrors={serverErrors}
        />
      </div>
    </>
  );
}
