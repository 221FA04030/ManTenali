import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Leaf, UtensilsCrossed } from 'lucide-react';
import { Card } from '../../../components/ui/Card.jsx';
import { formatINR } from '../../../lib/format.js';
import { cn } from '../../../lib/cn.js';
import { typesOf } from '../food.js';

/** Green square (veg) or red square (non-veg), as on Indian food packs. */
function VegMark({ isVeg }) {
  const { t } = useTranslation();
  return (
    <span
      role="img"
      aria-label={t(isVeg ? 'food.veg' : 'food.nonVeg')}
      className={cn('flex h-4 w-4 shrink-0 items-center justify-center rounded-[3px] border-2', isVeg ? 'border-emerald-600' : 'border-red-600')}
    >
      <span className={cn('h-1.5 w-1.5 rounded-full', isVeg ? 'bg-emerald-600' : 'bg-red-600')} />
    </span>
  );
}

/**
 * A food business's page: what it serves (each a link to that Food & Drinks category),
 * veg-friendly and price range, then its menu with prices as the owner gave them.
 */
export function FoodDetails({ business: b }) {
  const { t, i18n } = useTranslation();
  const [vegOnly, setVegOnly] = useState(false);
  const serves = typesOf(b.food?.cuisines);
  const menu = b.food?.menu ?? [];
  const hasNonVeg = menu.some((s) => s.items.some((i) => !i.isVeg));
  const sections = menu.map((s) => ({ ...s, items: vegOnly ? s.items.filter((i) => i.isVeg) : s.items })).filter((s) => s.items.length > 0);
  return (
    <Card className="flex flex-col gap-4">
      <h2 className="flex items-center gap-2 text-base font-bold">
        <UtensilsCrossed className="h-5 w-5 text-primary" aria-hidden="true" />
        {t('food.menuTitle')}
      </h2>
      {(serves.length > 0 || b.food?.isVegFriendly || b.priceRange) && (
        <div className="flex flex-wrap gap-1.5">
          {serves.map((x) => (
            <Link key={x.key} to={`/food/${x.key}`} className="rounded-full bg-primary-light px-3 py-1 text-[12.5px] font-semibold text-primary-dark hover:underline">
              {t(`food.types.${x.key}.name`)}
            </Link>
          ))}
          {b.food?.isVegFriendly && (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-3 py-1 text-[12.5px] font-semibold text-emerald-800">
              <Leaf className="h-3.5 w-3.5" aria-hidden="true" />
              {t('food.vegFriendly')}
            </span>
          )}
          {b.priceRange && (
            <span className="rounded-full bg-surface-soft px-3 py-1 text-[12.5px] font-semibold text-heading ring-1 ring-line">
              {'₹'.repeat(b.priceRange)} · {t(`food.price.${b.priceRange}`)}
            </span>
          )}
        </div>
      )}
      {menu.length === 0 ? (
        <p className="text-sm text-meta">{t('food.noMenu')}</p>
      ) : (
        <>
          {hasNonVeg && (
            <label className="flex min-h-[44px] items-center gap-2 self-start text-sm font-medium text-heading">
              <input type="checkbox" checked={vegOnly} onChange={(e) => setVegOnly(e.target.checked)} className="h-4 w-4 accent-emerald-600" />
              {t('food.vegOnly')}
            </label>
          )}
          {sections.map((s, si) => (
            <section key={`${s.section}-${si}`} aria-label={s.section}>
              <h3 className="mb-1 text-[13px] font-bold uppercase tracking-wide text-primary-dark">{s.section}</h3>
              <ul className="divide-y divide-line">
                {s.items.map((item, ii) => (
                  <li key={`${item.name}-${ii}`} className="flex items-center gap-3 py-2">
                    <VegMark isVeg={item.isVeg} />
                    <span className="min-w-0 flex-1 text-[15px] text-heading">{item.name}</span>
                    <span className="font-semibold tabular-nums text-heading">{formatINR(item.price, i18n.language)}</span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          <p className="text-xs text-meta">{t('food.menuNote')}</p>
        </>
      )}
    </Card>
  );
}
