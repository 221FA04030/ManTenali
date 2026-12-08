import { useTranslation } from 'react-i18next';
import { Leaf } from 'lucide-react';
import { Photo } from '../../../components/ui/Photo.jsx';
import { formatINR } from '../../../lib/format.js';
import { PlaceCard, ProviderSkeleton } from '../../businesses/components/PlaceCard.jsx';
import { FOOD_TYPES, typesOf } from '../food.js';

/** "From ₹40" (lowest menu price), else the price range (₹ budget - ₹₹₹ premium), else nothing. */
export function priceText(b, t, lang) {
  if (b.food?.fromPrice !== null && b.food?.fromPrice !== undefined) return t('food.fromPrice', { price: formatINR(b.food.fromPrice, lang) });
  if (b.priceRange) return `${'₹'.repeat(b.priceRange)} · ${t(`food.price.${b.priceRange}`)}`;
  return null;
}

/**
 * A food listing in the shared list-card style: the place's own photo (else the photo of what it
 * serves, with a veg-friendly badge), name, place, what it serves, a line of its description,
 * price, real rating and open status; Call and WhatsApp when the place gave a number. The card
 * opens the place's page (menu, hours, reviews).
 */
export function FoodCard({ business: b, type }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const serves = typesOf(b.food?.cuisines);
  const fallbackType = type ?? serves[0] ?? FOOD_TYPES[0];
  const price = priceText(b, t, lang);
  const fallback = <Photo name={fallbackType.photo} alt="" sizes="140px" className="h-full w-full bg-gray-100" />;
  const veg = b.food?.isVegFriendly && (
    <span className="absolute bottom-1.5 left-1.5 inline-flex items-center gap-0.5 rounded-md bg-white/95 px-1.5 py-0.5 text-[10.5px] font-bold text-emerald-700 ring-1 ring-emerald-600/20">
      <Leaf className="h-3 w-3" aria-hidden="true" />
      {t('food.vegFriendly')}
    </span>
  );
  return (
    <PlaceCard business={b} fallback={fallback} photoAlt={b.name} badge={veg}>
      {serves.length > 0 && <p className="truncate text-[12.5px] font-semibold text-primary-dark">{serves.map((x) => t(`food.types.${x.key}.name`)).join(' · ')}</p>}
      {b.food?.summary && <p className="line-clamp-2 text-[12.5px] leading-snug text-meta">{b.food.summary}</p>}
      {price && <p className="text-[13.5px] font-bold text-heading">{price}</p>}
    </PlaceCard>
  );
}

export const FoodCardSkeleton = ProviderSkeleton;
