import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { CalendarDays, Check, Info, Megaphone } from 'lucide-react';
import { PageHeader } from '../../../components/ui/Header.jsx';
import { Card } from '../../../components/ui/Card.jsx';
import { useToast } from '../../../components/ui/Toast.jsx';
import { errorMessageKey } from '../../../lib/apiClient.js';
import { cn } from '../../../lib/cn.js';
import { EventForm, eventPayload } from '../components/EventForm.jsx';
import { AdForm, adPayload } from '../components/AdForm.jsx';
import { EvidenceUploader } from '../components/EvidenceUploader.jsx';
import { eventsApi, useEventMutation, MAX_EVIDENCE } from '../api.js';

/** Evidence must be uploaded (at least one) before submitting an event; for ads it is optional. */
export function evidenceErrors(items, { required = true } = {}) {
  if (items.some((i) => i.status === 'uploading')) return { evidence: 'evidence.v.wait' };
  if (required && !items.some((i) => i.status === 'done')) return { evidence: 'evidence.v.required' };
  return {};
}

const evidenceBody = (items) =>
  items.filter((i) => i.status === 'done').map((i) => ({ publicId: i.publicId, kind: i.kind, note: i.note.trim() || undefined, filename: i.name }));

/** The two big choices at the top of the form: Event or Advertisement. */
function KindChooser({ value, onChange }) {
  const { t } = useTranslation();
  const options = [
    { kind: 'event', icon: CalendarDays, title: t('ads.chooseEvent'), body: t('ads.chooseEventBody') },
    { kind: 'ad', icon: Megaphone, title: t('ads.chooseAd'), body: t('ads.chooseAdBody') },
  ];
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 font-display text-[18px] font-bold text-heading">{t('ads.chooseTitle')}</legend>
      <div role="radiogroup" aria-label={t('ads.chooseTitle')} className="grid grid-cols-2 gap-3">
        {options.map(({ kind, icon: Icon, title, body }) => {
          const on = value === kind;
          return (
            <button
              key={kind}
              type="button"
              role="radio"
              aria-checked={on}
              data-kind={kind}
              onClick={() => onChange(kind)}
              className={cn(
                'relative flex min-h-[112px] flex-col items-start gap-1.5 rounded-card p-3 text-left ring-2 transition-colors focus-visible:outline-none focus-visible:ring-primary',
                on ? 'bg-primary-light ring-primary' : 'bg-white ring-line hover:ring-primary/40',
              )}
            >
              <span aria-hidden="true" className={cn('flex h-10 w-10 items-center justify-center rounded-xl', on ? 'bg-primary text-white' : 'bg-primary-light text-primary')}>
                <Icon className="h-5 w-5" strokeWidth={1.9} />
              </span>
              <span className="font-bold leading-tight text-heading">{title}</span>
              <span className="text-[12.5px] leading-snug text-meta">{body}</span>
              {on && (
                <span aria-hidden="true" className="absolute right-2.5 top-2.5 flex h-5 w-5 items-center justify-center rounded-full bg-primary text-white">
                  <Check className="h-3.5 w-3.5" strokeWidth={3} />
                </span>
              )}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

/**
 * /events/submit - the one Events & Ads submission page. The person first picks
 * Event or Advertisement (also ?type=ad), then sees only that type's fields.
 * Either way the post stays private until the team approves it.
 */
export default function SubmitEventPage() {
  const { t } = useTranslation();
  const toast = useToast();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const kind = params.get('type') === 'ad' ? 'ad' : params.get('type') === 'event' ? 'event' : null;
  const [evidence, setEvidence] = useState([]);
  const [serverErrors, setServerErrors] = useState({});
  const isAd = kind === 'ad';
  const extra = evidenceErrors(evidence, { required: !isAd });

  const choose = (k) => {
    setServerErrors({});
    setParams({ type: k }, { replace: true });
  };

  const mutation = useEventMutation(
    (body) => eventsApi.submit({ ...body, ...(evidence.some((i) => i.status === 'done') || !isAd ? { evidence: evidenceBody(evidence) } : {}) }),
    {
      onSuccess: (e) => {
        const key = e.kind === 'ad' ? 'ads.toast.submitted' : 'toasts.eventSubmitted';
        toast.success(t(`${key}.title`), { description: t(`${key}.desc`) });
        navigate(`/events/submissions/${e.id}`, { replace: true, state: { justSubmitted: true } });
      },
      onError: (err) => {
        setServerErrors(err.fieldErrors ?? {});
        toast.error(t(isAd ? 'ads.toast.failed' : 'toasts.eventFailed'), { description: [409, 429].includes(err.status) ? err.message : t(errorMessageKey(err)) });
      },
    },
  );

  const evidenceCard = (
    <Card className="flex flex-col gap-3">
      <h2 className="text-base font-bold">{isAd ? t('ads.proofOptional') : `${t('evidence.title')} *`}</h2>
      {isAd && <p className="text-xs text-ink-soft">{t('ads.proofHint')}</p>}
      <EvidenceUploader items={evidence} onChange={setEvidence} max={MAX_EVIDENCE} />
      {extra.evidence && <p className="text-sm text-ink-muted">{t(extra.evidence)}</p>}
      {serverErrors['evidence'] && <p className="text-sm text-red-700">{serverErrors['evidence']}</p>}
    </Card>
  );

  return (
    <>
      <PageHeader title={isAd ? t('ads.submitTitle') : kind === 'event' ? t('events.submitTitle') : t('ads.submitAnyTitle')} />
      <div className="flex flex-col gap-4 p-4">
        <KindChooser value={kind} onChange={choose} />
        {kind && (
          <div className="flex gap-3 rounded-card bg-brand-50 p-4 text-sm text-ink-muted ring-1 ring-line">
            <Info className="h-5 w-5 shrink-0 text-brand-700" aria-hidden="true" />
            <p>{isAd ? t('ads.submitIntro') : t('events.submitIntro')}</p>
          </div>
        )}
        {kind === 'event' && (
          <EventForm
            key="event"
            mode="submission"
            onSubmit={(state) => mutation.mutate(eventPayload(state))}
            submitting={mutation.isPending}
            submitLabel={t('events.submitForReview')}
            serverErrors={serverErrors}
            extraErrors={extra}
          >
            {evidenceCard}
          </EventForm>
        )}
        {kind === 'ad' && (
          <AdForm
            key="ad"
            mode="submission"
            onSubmit={(state) => {
              if (extra.evidence) return toast.error(t(extra.evidence));
              mutation.mutate(adPayload(state));
            }}
            submitting={mutation.isPending}
            submitLabel={t('events.submitForReview')}
            serverErrors={serverErrors}
          >
            {evidenceCard}
          </AdForm>
        )}
        {!kind && <p className="text-center text-sm text-meta">{t('ads.chooseHint')}</p>}
      </div>
    </>
  );
}
