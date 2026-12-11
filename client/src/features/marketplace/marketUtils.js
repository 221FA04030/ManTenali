import { Bed, BedDouble, Bike, BookOpen, Car, Dumbbell, House, Lamp, Laptop, Music, Package, PawPrint, Shirt, Smartphone, Sofa, Tractor, Wrench } from 'lucide-react';
import { formatINR } from '../../lib/format.js';

/** Icon per category key (marketplace.categories.js `icon`). */
export const CATEGORY_ICONS = {
  smartphone: Smartphone,
  laptop: Laptop,
  book: BookOpen,
  bed: Bed,
  'bed-double': BedDouble,
  bike: Bike,
  dumbbell: Dumbbell,
  lamp: Lamp,
  music: Music,
  house: House,
  'paw-print': PawPrint,
  car: Car,
  sofa: Sofa,
  tractor: Tractor,
  shirt: Shirt,
  wrench: Wrench,
  package: Package,
};
export const iconFor = (cat) => CATEGORY_ICONS[cat?.icon] ?? Package;

/** Name in the current language (falls back to English). */
export const nameOf = (item, lang) => (item ? (lang === 'te' && item.name?.te) || item.name?.en || '' : '');

/** Categories offered for new ads and shown in the grid (older town categories are only for existing ads). */
/** Hostels and rents have their own screens: their old marketplace category links open those. */
export const OWN_SCREEN = { hostels: '/hostels', rooms: '/rents' };
export const offeredCategories =(data) => (data?.categories ?? []).filter((c) => !c.legacy && !c.separate);
/** Categories a new ad can go in: the marketplace ones plus Hostels and Rents (which have their own screens). */
export const postableCategories = (data) => (data?.categories ?? []).filter((c) => !c.legacy);
/** Subcategories offered for new ads and as filters. */
export const offeredSubcategories = (cat) => (cat?.subcategories ?? []).filter((s) => !s.legacy);

/** Condition shown on cards: New, Like new, or Used (good, fair, for parts). */
export function conditionGroup(condition) {
  if (!condition) return null;
  return condition === 'new' || condition === 'like_new' ? condition : 'used';
}

export function findCategory(data, key) {
  return data?.categories?.find((c) => c.key === key) ?? null;
}
export function findSubcategory(data, categoryKey, subKey) {
  return findCategory(data, categoryKey)?.subcategories.find((s) => s.key === subKey) ?? null;
}

/**
 * "₹8,500", "₹9,000 / month", "From ₹300 / visit", "Free", "Price on request".
 * Rent and service prices always say what they are per, so rent is never mistaken for a sale price.
 */
export function priceLabel(listing, t, lang) {
  const { price, priceUnit, listingType } = listing;
  if (price === null || price === undefined) return t('market.price.onRequest');
  if (price === 0 && listingType === 'sale') return t('market.price.free');
  const amount = formatINR(price, lang);
  if (listingType === 'sale' || priceUnit === 'total') return amount;
  return t('market.price.per', { amount, unit: t(`market.units.${priceUnit}`) });
}

/** Does a category field apply to this subcategory / listing type? (mirrors the server's rule) */
export function fieldApplies(field, subcategory, listingType) {
  const w = field.when;
  if (!w) return true;
  if (w.subcategories && !w.subcategories.includes(subcategory)) return false;
  if (w.listingTypes && !w.listingTypes.includes(listingType)) return false;
  return true;
}

export function isRequired(cat, key, subcategory) {
  return (cat.required ?? []).includes(key) || (cat.requiredFor?.[key] ?? []).includes(subcategory);
}

/** Readable value of a detail for the listing page. */
export function attributeValue(key, value, t) {
  if (value === null || value === undefined || value === '') return null;
  if (['furnishing', 'parking', 'gender', 'fuel', 'hostelFor', 'sharing', 'food', 'ac', 'availability', 'postedBy', 'rentalAvailability'].includes(key)) return t(`market.options.${key}.${value}`);
  if (key === 'facilities') return Array.isArray(value) && value.length ? value.map((v) => t(`market.options.facilities.${v}`)).join(', ') : null;
  if (key === 'distanceKm') return t('market.fieldUnits.kmFromCampus', { n: value });
  if (key === 'builtUpArea') return t('market.fieldUnits.sqft', { n: value });
  if (key === 'landArea') return t('market.fieldUnits.cents', { n: value });
  if (key === 'ageMonths') return value >= 24 && value % 12 === 0 ? t('market.fieldUnits.years', { count: value / 12 }) : t('market.fieldUnits.months', { count: value });
  if (key === 'kmDriven') return t('market.fieldUnits.km', { n: Number(value).toLocaleString('en-IN') });
  if (key === 'deposit') return formatINR(value);
  return String(value);
}
