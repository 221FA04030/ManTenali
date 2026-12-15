import { useTranslation } from 'react-i18next';
import { cn } from '../../../lib/cn.js';

/** Type filter shared by the admin Events & Ads pages: All, Events, Ads. */
export function KindFilter({ value, onChange }) {
  const { t } = useTranslation();
  return (
    <div role="group" aria-label={t('ads.admin.typeFilter')} className="flex rounded-full bg-white p-1 ring-1 ring-line">
      {[undefined, 'event', 'ad'].map((k) => (
        <button
          key={k ?? 'all'}
          type="button"
          aria-pressed={value === k}
          onClick={() => onChange(k)}
          className={cn('min-h-[36px] flex-1 rounded-full px-3 text-sm font-semibold', value === k ? 'bg-primary text-white' : 'text-heading hover:bg-primary-light')}
        >
          {t(k === 'event' ? 'ads.tabs.events' : k === 'ad' ? 'ads.tabs.ads' : 'ads.tabs.all')}
        </button>
      ))}
    </div>
  );
}
