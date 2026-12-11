import { useTranslation } from 'react-i18next';
import { Check, Clock3, X } from 'lucide-react';
import { cn } from '../../../lib/cn.js';
import { cldUrl } from '../../../lib/cloudinary.js';
import { STATUS_META, CATEGORY_META, stepStates } from '../status.js';

/** Status badge: icon and words (never colour alone). */
export function SubmissionStatusBadge({ status, size = 'sm', className }) {
  const { t } = useTranslation();
  const meta = STATUS_META[status] ?? STATUS_META.DRAFT;
  const Icon = meta.icon;
  return (
    <span
      className={cn(
        'inline-flex w-fit items-center gap-1 rounded-full font-bold uppercase tracking-wide',
        size === 'lg' ? 'px-3 py-1.5 text-[13px]' : 'px-2 py-0.5 text-[11px]',
        meta.tone,
        className,
      )}
    >
      <Icon className={size === 'lg' ? 'h-4 w-4' : 'h-3.5 w-3.5'} aria-hidden="true" />
      {t(`submissions.status.${status}`)}
    </span>
  );
}

/** Square thumbnail: the listing's first photo, else the category's icon on a pale square. */
export function SubmissionThumb({ sub, size = 72 }) {
  const Icon = (CATEGORY_META[sub.category] ?? CATEGORY_META.product).icon;
  if (sub.image?.url) {
    return (
      <img
        src={cldUrl(sub.image.url, { w: size * 2, h: size * 2 })}
        alt=""
        width={size}
        height={size}
        loading="lazy"
        decoding="async"
        style={{ width: size, height: size }}
        className="shrink-0 rounded-xl bg-primary-light object-cover"
      />
    );
  }
  return (
    <span style={{ width: size, height: size }} className="flex shrink-0 items-center justify-center rounded-xl bg-primary-light text-primary/70">
      <Icon className="h-7 w-7" aria-hidden="true" />
    </span>
  );
}

const STEP_STYLE = {
  done: { dot: 'bg-primary text-white', line: 'bg-primary', text: 'text-heading', icon: Check },
  current: { dot: 'bg-amber-500 text-white ring-4 ring-amber-100', line: 'bg-line', text: 'text-amber-900', icon: Clock3 },
  failed: { dot: 'bg-red-600 text-white', line: 'bg-line', text: 'text-red-800', icon: X },
  upcoming: { dot: 'bg-gray-200 text-gray-500', line: 'bg-line', text: 'text-meta', icon: null },
};
const STEPS = ['submitted', 'review', 'published'];

/**
 * Submitted -> Under review -> Approved & published, from the submission's real status.
 * Green done, amber current, red where it stopped, grey still to come.
 */
export function SubmissionProgress({ sub, className }) {
  const { t } = useTranslation();
  const states = stepStates(sub);
  return (
    <ol className={cn('flex flex-col', className)} aria-label={t('submissions.steps.label')}>
      {STEPS.map((key, i) => {
        const state = states[i];
        const st = STEP_STYLE[state];
        const Icon = st.icon;
        // A step that stopped says why (rejected, changes requested, taken down).
        const labelKey = state === 'failed' ? (i === 2 || sub.status === 'TAKEN_DOWN' ? 'takenDown' : 'rejected') : sub.status === 'CHANGES_REQUESTED' && i === 1 ? 'changes' : key;
        return (
          <li key={key} className="flex gap-3">
            <span className="flex flex-col items-center">
              <span className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-bold', st.dot)}>
                {Icon ? <Icon className="h-4 w-4" strokeWidth={3} aria-hidden="true" /> : i + 1}
              </span>
              {i < STEPS.length - 1 && <span className={cn('my-1 w-0.5 flex-1 rounded-full', st.line)} style={{ minHeight: 18 }} aria-hidden="true" />}
            </span>
            <span className={cn('flex min-w-0 flex-col pb-3', i === STEPS.length - 1 && 'pb-0')}>
              <span className={cn('text-[14px] font-bold uppercase tracking-wide', st.text)}>
                {t(`submissions.steps.${labelKey}.title`)}
                <span className="sr-only"> ({t(`submissions.steps.state.${state}`)})</span>
              </span>
              <span className="text-[13px] leading-snug text-meta">{t(`submissions.steps.${labelKey}.body`)}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}
