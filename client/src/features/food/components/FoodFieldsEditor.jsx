import { useTranslation } from 'react-i18next';
import { Plus, Trash2 } from 'lucide-react';
import { Card } from '../../../components/ui/Card.jsx';
import { Input } from '../../../components/ui/Input.jsx';
import { Button } from '../../../components/ui/Button.jsx';
import { cn } from '../../../lib/cn.js';
import { FOOD_TYPES, MAX_FOOD_TYPES, PRICE_RANGES, typesOf } from '../food.js';

const emptyItem = () => ({ name: '', price: '', isVeg: true });
const emptySection = () => ({ section: '', items: [emptyItem()] });

/** A listing's food details -> form state (older cuisines shown as today's types; prices as text). */
export function foodToState(b) {
  return {
    priceRange: b?.priceRange ? String(b.priceRange) : '',
    foodTypes: typesOf(b?.food?.cuisines).map((x) => x.key),
    isVegFriendly: Boolean(b?.food?.isVegFriendly),
    menu: (b?.food?.menu ?? []).map((s) => ({ section: s.section, items: s.items.map((i) => ({ name: i.name, price: String(i.price), isVeg: Boolean(i.isVeg) })) })),
  };
}

/** Form state -> API fields { priceRange, food }. Blank menu rows are left out. */
export function stateToFood(s) {
  const menu = s.menu
    .map((sec) => ({
      section: sec.section.trim(),
      items: sec.items.filter((i) => i.name.trim() || String(i.price).trim()).map((i) => ({ name: i.name.trim(), price: Number(i.price), isVeg: Boolean(i.isVeg) })),
    }))
    .filter((sec) => sec.section || sec.items.length);
  return { priceRange: s.priceRange ? Number(s.priceRange) : null, food: { cuisines: s.foodTypes, isVegFriendly: s.isVegFriendly, menu } };
}

/** Errors of the food part, keyed like the server's fields: { 'food.cuisines': key, 'food.menu': key }. */
export function validateFood(s, { publishing }) {
  const e = {};
  if (publishing && s.foodTypes.length === 0) e['food.cuisines'] = 'food.v.types';
  for (const sec of stateToFood(s).food.menu) {
    const bad = !sec.section ? 'food.v.section' : !sec.items.length ? 'food.v.items' : sec.items.find((i) => !i.name) ? 'food.v.itemName' : sec.items.find((i) => !Number.isFinite(i.price) || i.price < 0 || i.price > 100000) ? 'food.v.price' : null;
    if (bad) {
      e['food.menu'] = bad;
      break;
    }
  }
  return e;
}

/** What the place serves (one or more food types), veg-friendly, price range and an editable menu with prices. */
export function FoodFieldsEditor({ value, onChange, errors = {} }) {
  const { t } = useTranslation();
  const set = (patch) => onChange({ ...value, ...patch });
  const setSection = (si, patch) => set({ menu: value.menu.map((s, j) => (j === si ? { ...s, ...patch } : s)) });
  const setItem = (si, ii, patch) => setSection(si, { items: value.menu[si].items.map((it, j) => (j === ii ? { ...it, ...patch } : it)) });
  const toggleType = (key) => {
    const has = value.foodTypes.includes(key);
    if (!has && value.foodTypes.length >= MAX_FOOD_TYPES) return;
    set({ foodTypes: has ? value.foodTypes.filter((x) => x !== key) : FOOD_TYPES.map((x) => x.key).filter((k) => k === key || value.foodTypes.includes(k)) });
  };
  return (
    <Card className="flex flex-col gap-4">
      <h2 className="text-base font-bold">{t('food.form.title')}</h2>
      <fieldset aria-invalid={errors['food.cuisines'] ? 'true' : undefined} tabIndex={-1}>
        <legend className="mb-1 text-sm font-semibold text-heading">{t('food.form.types', { max: MAX_FOOD_TYPES })} *</legend>
        <p className="mb-2 text-xs text-meta">{t('food.form.typesHint')}</p>
        <div className="flex flex-wrap gap-2">
          {FOOD_TYPES.map((x) => {
            const on = value.foodTypes.includes(x.key);
            return (
              <label
                key={x.key}
                className={cn(
                  'inline-flex min-h-[40px] cursor-pointer items-center rounded-full px-3.5 text-[13px] font-semibold ring-1 ring-inset transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary',
                  on ? 'bg-primary text-white ring-primary' : 'bg-white text-heading ring-line hover:ring-primary/50',
                )}
              >
                <input type="checkbox" className="sr-only" checked={on} onChange={() => toggleType(x.key)} />
                {t(`food.types.${x.key}.name`)}
              </label>
            );
          })}
        </div>
        {errors['food.cuisines'] && <p className="mt-2 text-sm text-red-700">{errors['food.cuisines']}</p>}
      </fieldset>

      <label className="flex min-h-[44px] items-center gap-2 text-sm font-medium text-heading">
        <input type="checkbox" checked={value.isVegFriendly} onChange={(e) => set({ isVegFriendly: e.target.checked })} className="h-4 w-4 accent-emerald-600" />
        {t('food.form.vegFriendly')}
      </label>

      <Input as="select" label={t('food.form.priceRange')} value={value.priceRange} onChange={(e) => set({ priceRange: e.target.value })}>
        <option value="">{t('form.choose')}</option>
        {PRICE_RANGES.map((n) => (
          <option key={n} value={n}>
            {'₹'.repeat(n)} - {t(`food.price.${n}`)}
          </option>
        ))}
      </Input>

      <div className="flex flex-col gap-3">
        <div>
          <h3 className="text-sm font-semibold text-heading">{t('food.form.menu')}</h3>
          <p className="text-xs text-meta">{t('food.form.menuHint')}</p>
        </div>
        {value.menu.map((sec, si) => (
          <div key={si} className="flex flex-col gap-2 rounded-xl bg-surface-soft p-3 ring-1 ring-line">
            <div className="flex items-end gap-2">
              <Input className="flex-1" label={t('food.form.section')} placeholder={t('food.form.sectionPlaceholder')} maxLength={60} value={sec.section} onChange={(e) => setSection(si, { section: e.target.value })} />
              <Button variant="ghost" size="sm" aria-label={t('food.form.removeSection')} onClick={() => set({ menu: value.menu.filter((_, j) => j !== si) })}>
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
            {sec.items.map((it, ii) => (
              <div key={ii} className="grid grid-cols-[minmax(0,1fr)_6rem_auto] items-end gap-2">
                <Input label={t('food.form.item')} maxLength={80} value={it.name} onChange={(e) => setItem(si, ii, { name: e.target.value })} />
                <Input label={t('food.form.price')} type="number" inputMode="decimal" min="0" value={it.price} onChange={(e) => setItem(si, ii, { price: e.target.value })} />
                <Button variant="ghost" size="sm" aria-label={t('food.form.removeItem')} onClick={() => setSection(si, { items: sec.items.filter((_, j) => j !== ii) })}>
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </Button>
                <label className="col-span-3 -mt-1 flex items-center gap-2 text-[13px] text-heading">
                  <input type="checkbox" checked={it.isVeg} onChange={(e) => setItem(si, ii, { isVeg: e.target.checked })} className="h-4 w-4 accent-emerald-600" />
                  {t('food.veg')}
                </label>
              </div>
            ))}
            <Button variant="soft" size="sm" className="self-start" onClick={() => setSection(si, { items: [...sec.items, emptyItem()] })}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              {t('food.form.addItem')}
            </Button>
          </div>
        ))}
        <Button variant="secondary" size="sm" className="self-start" onClick={() => set({ menu: [...value.menu, emptySection()] })}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          {t('food.form.addSection')}
        </Button>
        {errors['food.menu'] && <p className="text-sm text-red-700">{errors['food.menu']}</p>}
      </div>
    </Card>
  );
}
