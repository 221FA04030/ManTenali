import { useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { PageHeader } from '../../../components/ui/Header.jsx';
import { ListSkeleton } from '../../../components/ui/Skeleton.jsx';
import { ErrorState } from '../../../components/ui/ErrorState.jsx';
import { useToast } from '../../../components/ui/Toast.jsx';
import { errorMessageKey } from '../../../lib/apiClient.js';
import { EventForm, eventPayload } from '../../events/components/EventForm.jsx';
import { AdForm, adPayload } from '../../events/components/AdForm.jsx';
import { eventsApi, useEventMutation, useEventReview } from '../../events/api.js';

/** /admin/events/new (?type=ad for an ad) and /admin/events/:id/edit, for events and ads alike (FR-EVT-3). */
export default function AdminEventFormPage() {
  const { id } = useParams();
  const isNew = !id;
  const { t } = useTranslation();
  const toast = useToast();
  const navigate = useNavigate();
  const [serverErrors, setServerErrors] = useState({});
  const existing = useEventReview(id);
  const [params] = useSearchParams();
  const isAd = isNew ? params.get('type') === 'ad' : existing.data?.kind === 'ad';
  const toBody = (state) => {
    const opts = { admin: true, editing: !isNew };
    return isAd ? adPayload(state, opts) : eventPayload(state, opts);
  };

  const mutation = useEventMutation(
    (state) => (isNew ? eventsApi.adminCreate(toBody(state)) : eventsApi.adminUpdate(id, toBody(state))),
    {
      onSuccess: () => {
        toast.success(t('form.saved'));
        navigate('/admin/events');
      },
      onError: (err) => {
        setServerErrors(err.fieldErrors ?? {});
        toast.error(err.status === 409 ? err.message : t(errorMessageKey(err)));
      },
    },
  );

  return (
    <>
      <PageHeader title={isAd ? (isNew ? t('ads.admin.new') : t('ads.admin.edit')) : isNew ? t('eventAdmin.new') : t('eventAdmin.edit')} />
      <div className="p-4">
        {!isNew && existing.isPending ? (
          <ListSkeleton rows={3} />
        ) : !isNew && existing.isError ? (
          <ErrorState error={existing.error} onRetry={existing.refetch} />
        ) : isAd ? (
          <AdForm
            key={existing.data?.id ?? 'new-ad'}
            mode="admin"
            ad={isNew ? undefined : existing.data}
            requireFuture={isNew}
            onSubmit={(state) => mutation.mutate(state)}
            submitting={mutation.isPending}
            serverErrors={serverErrors}
          />
        ) : (
          <EventForm
            key={existing.data?.id ?? 'new'}
            mode="admin"
            event={isNew ? undefined : existing.data}
            requireFuture={isNew}
            onSubmit={(state) => mutation.mutate(state)}
            submitting={mutation.isPending}
            serverErrors={serverErrors}
          />
        )}
      </div>
    </>
  );
}
