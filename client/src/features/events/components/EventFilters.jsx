import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CalendarDays, ChevronDown } from 'lucide-react';
import { formatIsoDate } from '../../../lib/dates.js';
import { chip } from '../../businesses/components/BusinessFilters.jsx';
import { useCategories, categoryName } from '../../categories/api.js';
import { AD_CATEGORIES } from '../api.js';

/** Ad category chips (Ads tab). Ads have no date filter: they show while valid. */
function AdCategoryChips({ value, onChange }) {
  const { t } = useTranslation();
  return (
    <div role="group" aria-label={t('ads.f.category')} className="no-scrollbar -mx-4 flex items-center gap-2 overflow-x-auto px-4 py-1">
      <button type="button" className={chip(!value.adCategory)} aria-pressed={!value.adCategory} onClick={() => onChange({ adCategory: undefined })}>
        {t('business.allCategories')}
      </button>
      {AD_CATEGORIES.map((c) => (
        <button key={c} type="button" className={chip(value.adCategory === c)} aria-pressed={value.adCategory === c} onClick={() => onChange({ adCategory: c })}>
          {t(`ads.categories.${c}`)}
        </button>
      ))}
    </div>
  );
}

/**
 * Filters under the Events & Ads tabs. Events: category chips, date range
 * (IST dates) and "show past events" (FR-EVT-1). All: dates only. Ads: ad categories.
 */
export function EventFilters({ value, onChange, kind }) {
  if (kind === 'ad') return <AdCategoryChips value={value} onChange={onChange} />;
  return <EventDateAndCategoryFilters value={value} onChange={onChange} showCategories={kind === 'event'} />;
}

function EventDateAndCategoryFilters({ value, onChange, showCategories }) {
  const { t, i18n } = useTranslation();
  const { data: categories = [] } = useCategories('event');
  const lang = i18n.language;
  const dated = Boolean(value.from || value.to || value.includePast);
  const range =
    value.from || value.to
      ? [value.from ? formatIsoDate(value.from, lang) : '…', value.to ? formatIsoDate(value.to, lang) : '…'].join(' – ')
      : t('events.anyDate');
  const [open, setOpen] = useState(dated); // starts open when a date filter is in the link
  const summary = value.includePast === 'true' ? `${range}, ${t('events.withPast')}` : range;
  return (
    <div className="flex flex-col gap-3">
      {showCategories && categories.length > 0 && (
        <div role="group" aria-label={t('business.category')} className="no-scrollbar -mx-4 flex items-center gap-2 overflow-x-auto px-4 py-1">
          <button type="button" className={chip(!value.categoryId)} aria-pressed={!value.categoryId} onClick={() => onChange({ categoryId: undefined })}>
            {t('business.allCategories')}
          </button>
          {categories.map((c) => (
            <button
              key={c.id}
              type="button"
              className={chip(value.categoryId === c.id)}
              aria-pressed={value.categoryId === c.id}
              onClick={() => onChange({ categoryId: c.id })}
            >
              {categoryName(c, i18n.language)}
            </button>
          ))}
        </div>
      )}
      {/* Dates fold away: most people want "what's coming up", so the list starts right under the chips. */}
      <details open={open} onToggle={(e) => setOpen(e.currentTarget.open)} className="group rounded-xl bg-white ring-1 ring-line">
        <summary className="flex min-h-tap cursor-pointer list-none items-center gap-2 px-3 text-[14px] font-semibold text-heading [&::-webkit-details-marker]:hidden">
          <CalendarDays className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
          {t('events.dates')}
          <span className="min-w-0 flex-1 truncate text-right font-normal text-meta">{summary}</span>
          <ChevronDown className="h-4 w-4 shrink-0 text-meta transition-transform group-open:rotate-180" aria-hidden="true" />
        </summary>
        <div className="flex flex-col gap-3 border-t border-line px-3 pb-2 pt-3">
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-xs font-semibold text-ink-muted">
              {t('events.from')}
              <input
                type="date"
                value={value.from ?? ''}
                onChange={(e) => onChange({ from: e.target.value || undefined })}
                className="min-h-tap rounded-xl border border-line bg-white px-2 text-sm text-ink"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-semibold text-ink-muted">
              {t('events.to')}
              <input
                type="date"
                value={value.to ?? ''}
                min={value.from}
                onChange={(e) => onChange({ to: e.target.value || undefined })}
                className="min-h-tap rounded-xl border border-line bg-white px-2 text-sm text-ink"
              />
            </label>
          </div>
          <label className="flex min-h-tap items-center gap-2 text-sm font-medium">
            <input
              type="checkbox"
              checked={value.includePast === 'true'}
              onChange={(e) => onChange({ includePast: e.target.checked ? 'true' : undefined })}
              className="h-5 w-5 accent-brand-700"
            />
            {t('events.showPast')}
          </label>
        </div>
      </details>
    </div>
  );
}
