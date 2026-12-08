/**
 * Food & Drinks (/food): food businesses of the Tenali directory (main category
 * `food-dining`, kind "food"), grouped by what they serve. Each type is a value of
 * `food.cuisines` on the server (FOOD_TYPES in businesses.model.js); `photo` is the
 * licensed photo of its card (assets/photos, credited in credits.json), also shown
 * on a listing without photos of its own. Labels: food.types.<key> in the locale files.
 */
import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/apiClient.js';

export const FOOD_MAIN_SLUG = 'food-dining';

export const FOOD_TYPES = Object.freeze([
  { key: 'biryani', photo: 'fd-biryani', group: 'food' },
  { key: 'south-indian', photo: 'fd-south', group: 'food' },
  { key: 'north-indian', photo: 'fd-north', group: 'food' },
  { key: 'fast-food', photo: 'fd-fastfood', group: 'food' },
  { key: 'pizza-burgers', photo: 'fd-pizza', group: 'food' },
  { key: 'chinese', photo: 'fd-chinese', group: 'food' },
  { key: 'snacks-street-food', photo: 'fd-street', group: 'food' },
  { key: 'bakery-cakes', photo: 'fd-bakery', group: 'food' },
  { key: 'sweets-desserts', photo: 'fd-sweets', group: 'food' },
  { key: 'ice-cream', photo: 'fd-icecream', group: 'food' },
  { key: 'fresh-juices', photo: 'fd-juice', group: 'drinks' },
  { key: 'milkshakes', photo: 'fd-shake', group: 'drinks' },
  { key: 'tea-coffee', photo: 'fd-tea', group: 'drinks' },
  { key: 'cool-drinks', photo: 'fd-cool', group: 'drinks' },
]);

export const FOOD_BANNER_PHOTO = 'fd-banner';
export const MAX_FOOD_TYPES = 8;
export const PRICE_RANGES = [1, 2, 3];

/** Older cuisines of the earlier food feature, shown under these types (as on the server). */
const ALIASES = {
  andhra: ['south-indian'],
  'bakery-sweets': ['bakery-cakes', 'sweets-desserts'],
  'snacks-chaat': ['snacks-street-food'],
  'juices-beverages': ['fresh-juices', 'cool-drinks'],
  cafe: ['tea-coffee'],
};

export const findFoodType = (key) => FOOD_TYPES.find((x) => x.key === key) ?? null;

/** A listing's food types (older cuisines mapped to today's types), in the screen's order. */
export function typesOf(cuisines = []) {
  const keys = new Set(cuisines.flatMap((c) => (findFoodType(c) ? [c] : (ALIASES[c] ?? []))));
  return FOOD_TYPES.filter((x) => keys.has(x.key));
}

/** How many published listings serve each type: { [key]: count }. */
export function useFoodTypeCounts() {
  return useQuery({
    queryKey: ['businesses', 'food-types'],
    queryFn: () => api.get('/businesses/food-types').then((r) => Object.fromEntries(r.data.types.map((x) => [x.key, x.count]))),
    staleTime: 5 * 60 * 1000,
  });
}
