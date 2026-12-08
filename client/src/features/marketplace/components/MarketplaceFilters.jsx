import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SlidersHorizontal } from 'lucide-react';
import { Modal } from '../../../components/ui/Modal.jsx';
import { Button } from '../../../components/ui/Button.jsx';
import { Input } from '../../../components/ui/Input.jsx';
import { chip } from '../../../components/ui/Chips.jsx';
import { TENALI_AREAS } from '../../../config/areas.js';

/** Filter keys kept in the address bar (and sent to GET /marketplace/listings). */
export const FILTER_KEYS = ['q', 'subcategory', 'listingType', 'condition', 'negotiable', 'area', 'minPrice', 'maxPrice', 'sort', 'bedrooms', 'furnishing', 'brand', 'fuel', 'minYear', 'breed'];

/** Extra filters per category (server-side, see marketplace.validation.js listQuery). */
const EXTRA = {
  mobiles: ['brand'],
  computers: ['brand'],
  electronics: ['brand'],
  rooms: ['furnishing'],
  bicycles: ['brand'],
  // older town categories (their existing ads)
  properties: ['bedrooms', 'furnishing'],
  vehicles: ['brand', 'fuel', 'minYear'],
  animals: ['breed'],
};
/** Condition choices in the filter: "Used" covers good, fair and for parts. */
const CONDITION_CHOICES = ['new', 'like_new', 'used'];

/** One-tap sort and filter chips above the results: newest, price, New, Used, Negotiable. */
export function QuickFilters({ value, onChange, showCondition = true, chipClass = chip }) {
  const { t } = useTranslation();
  const sort = value.sort ?? 'newest';
  const chips = [
    ...['newest', 'price_asc', 'price_desc'].map((k) => ({ key: k, label: t(`market.quick.${k}`), on: sort === k, patch: { sort: k === 'newest' ? undefined : k } })),
    ...(showCondition
      ? ['new', 'used'].map((k) => ({ key: k, label: t(`market.conditionGroups.${k}`), on: value.condition === k, patch: { condition: value.condition === k ? undefined : k } }))
      : []),
    { key: 'negotiable', label: t('market.negotiable'), on: value.negotiable === 'true', patch: { negotiable: value.negotiable === 'true' ? undefined : 'true' } },
  ];
  return chips.map((c) => (
    <button key={c.key} type="button" aria-pressed={c.on} className={chipClass(c.on)} onClick={() => onChange(c.patch)}>
      {c.label}
    </button>
  ));
}

const select =
  'min-h-tap w-full rounded-xl border border-line bg-white px-3 text-[15px] text-ink focus:border-brand-700 focus:outline-none focus:ring-2 focus:ring-line';

/** "Sort / Filter" button that opens a sheet; applying writes the filters back. */
export function MarketplaceFilters({ value, onApply, category, categories, chipClass = chip }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(value);
  const cat = categories?.categories?.find((c) => c.key === category);
  const set = (k, v) => setDraft((d) => ({ ...d, [k]: v }));
  const activeCount = FILTER_KEYS.filter((k) => k !== 'q' && k !== 'sort' && k !== 'subcategory' && value[k]).length;
  const types = cat ? cat.listingTypes : ['sale', 'rent'];

  const openSheet = () => {
    setDraft(value);
    setOpen(true);
  };
  const apply = () => {
    onApply(draft);
    setOpen(false);
  };
  const clear = () => {
    const keep = { q: value.q, subcategory: value.subcategory };
    setDraft(keep);
    onApply(keep);
    setOpen(false);
  };

  return (
    <>
      <button type="button" onClick={openSheet} className={chipClass(activeCount > 0)} aria-haspopup="dialog">
        <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
        {t('market.filters.button')}
        {activeCount > 0 && <span className="rounded-full bg-primary/15 px-1.5 text-xs">{activeCount}</span>}
      </button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={t('market.filters.title')}
        footer={
          <>
            <Button variant="secondary" onClick={clear}>
              {t('market.filters.clear')}
            </Button>
            <Button onClick={apply}>{t('market.filters.apply')}</Button>
          </>
        }
      >
        <div className="flex flex-col gap-5">
          <label className="flex flex-col gap-1.5 text-sm font-semibold text-ink">
            {t('market.filters.sort')}
            <select className={select} value={draft.sort ?? 'newest'} onChange={(e) => set('sort', e.target.value)}>
              {['newest', 'price_asc', 'price_desc'].map((s) => (
                <option key={s} value={s}>
                  {t(`market.sort.${s}`)}
                </option>
              ))}
            </select>
          </label>

          {types.length > 1 && (
            <fieldset>
              <legend className="mb-2 text-sm font-semibold text-ink">{t('market.filters.type')}</legend>
              <div className="flex flex-wrap gap-2">
                {['', ...types].map((ty) => (
                  <button key={ty || 'all'} type="button" aria-pressed={(draft.listingType ?? '') === ty} className={chip((draft.listingType ?? '') === ty)} onClick={() => set('listingType', ty || undefined)}>
                    {t(ty ? `market.types.${ty}` : 'market.types.all')}
                  </button>
                ))}
              </div>
            </fieldset>
          )}

          <fieldset className="grid grid-cols-2 gap-3">
            <legend className="mb-2 text-sm font-semibold text-ink">{t('market.filters.price')}</legend>
            <Input label={t('market.filters.min')} type="number" inputMode="numeric" min="0" value={draft.minPrice ?? ''} onChange={(e) => set('minPrice', e.target.value || undefined)} />
            <Input label={t('market.filters.max')} type="number" inputMode="numeric" min="0" value={draft.maxPrice ?? ''} onChange={(e) => set('maxPrice', e.target.value || undefined)} />
          </fieldset>

          <label className="flex flex-col gap-1.5 text-sm font-semibold text-ink">
            {t('market.filters.area')}
            <select className={select} value={draft.area ?? ''} onChange={(e) => set('area', e.target.value || undefined)}>
              <option value="">{t('market.filters.anyArea')}</option>
              {TENALI_AREAS.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </label>

          {(!cat || cat.condition) && (
            <label className="flex flex-col gap-1.5 text-sm font-semibold text-ink">
              {t('market.filters.condition')}
              <select className={select} value={draft.condition ?? ''} onChange={(e) => set('condition', e.target.value || undefined)}>
                <option value="">{t('market.filters.any')}</option>
                {CONDITION_CHOICES.map((c) => (
                  <option key={c} value={c}>
                    {t(`market.conditionGroups.${c}`)}
                  </option>
                ))}
              </select>
            </label>
          )}

          <label className="flex min-h-tap items-center gap-3 text-[15px] text-ink">
            <input type="checkbox" checked={draft.negotiable === 'true'} onChange={(e) => set('negotiable', e.target.checked ? 'true' : undefined)} className="h-5 w-5 accent-brand-700" />
            {t('market.filters.negotiableOnly')}
          </label>

          {(EXTRA[category] ?? []).map((k) =>
            k === 'furnishing' || k === 'fuel' ? (
              <label key={k} className="flex flex-col gap-1.5 text-sm font-semibold text-ink">
                {t(`market.fields.${k}`)}
                <select className={select} value={draft[k] ?? ''} onChange={(e) => set(k, e.target.value || undefined)}>
                  <option value="">{t('market.filters.any')}</option>
                  {(k === 'furnishing' ? ['unfurnished', 'semi_furnished', 'furnished'] : ['petrol', 'diesel', 'electric', 'cng', 'lpg', 'hybrid']).map((o) => (
                    <option key={o} value={o}>
                      {t(`market.options.${k}.${o}`)}
                    </option>
                  ))}
                </select>
              </label>
            ) : k === 'bedrooms' ? (
              <fieldset key={k}>
                <legend className="mb-2 text-sm font-semibold text-ink">{t('market.fields.bedrooms')}</legend>
                <div className="flex flex-wrap gap-2">
                  {['', '1', '2', '3', '4'].map((n) => (
                    <button key={n || 'any'} type="button" aria-pressed={(draft.bedrooms ?? '') === n} className={chip((draft.bedrooms ?? '') === n)} onClick={() => set('bedrooms', n || undefined)}>
                      {n ? t('market.filters.bedroomsAtLeast', { n }) : t('market.filters.any')}
                    </button>
                  ))}
                </div>
              </fieldset>
            ) : (
              <Input
                key={k}
                label={t(k === 'minYear' ? 'market.filters.minYear' : `market.fields.${k}`)}
                type={k === 'minYear' ? 'number' : 'text'}
                inputMode={k === 'minYear' ? 'numeric' : undefined}
                value={draft[k] ?? ''}
                onChange={(e) => set(k, e.target.value || undefined)}
              />
            ),
          )}
        </div>
      </Modal>
    </>
  );
}
