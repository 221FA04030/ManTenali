import { useTranslation } from 'react-i18next';
import { cn } from '../../../lib/cn.js';

const TONES = {
  active: 'bg-primary-light text-primary-dark',
  pending: 'bg-amber-100 text-amber-900',
  draft: 'bg-gray-100 text-gray-700',
  rejected: 'bg-red-100 text-red-800',
  changes_requested: 'bg-orange-100 text-orange-900',
  sold: 'bg-slate-800 text-white',
  rented: 'bg-slate-800 text-white',
  expired: 'bg-gray-200 text-gray-800',
  suspended: 'bg-red-700 text-white',
};

/** The status of an ad, in words (never colour alone). */
export function ListingStatusBadge({ status, className }) {
  const { t } = useTranslation();
  return (
    <span className={cn('inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-bold', TONES[status] ?? TONES.draft, className)}>
      {t(`market.status.${status}`)}
    </span>
  );
}
