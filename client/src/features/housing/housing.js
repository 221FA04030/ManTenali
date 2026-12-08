/**
 * Hostels (/hostels) and Rents (/rents): two screens over marketplace ads in the
 * `hostels` and `rooms` categories (marketplace.categories.js, `separate: true`),
 * which the general marketplace leaves out. Each screen has its own category
 * tiles, filters and card details. The address holds the choices: `type` (a tile)
 * and the filter keys below, so links can be shared and Back works.
 */
import { BedDouble, House } from 'lucide-react';

/** A filter: `key` is the URL and API parameter; `options` its values (labels in housing.filters.<key>.<value>). */
const HOSTEL_FILTERS = [
  { key: 'hostelFor', options: ['boys', 'girls', 'co_living'] },
  { key: 'maxPrice', options: ['3000', '5000', '8000', '12000'], label: 'budget' },
  { key: 'food', options: ['true'] },
  { key: 'ac', options: ['ac', 'non_ac'] },
  { key: 'sharing', options: ['single', 'shared'] },
  { key: 'facilities', multi: true, options: ['wifi', 'laundry', 'hot_water', 'power_backup', 'ro_water', 'cctv', 'security', 'housekeeping', 'study_room', 'gym', 'parking', 'attached_bathroom'] },
];

const RENT_FILTERS = [
  { key: 'rent', options: ['0-5000', '5000-10000', '10000-20000', '20000-'], label: 'rentRange' }, // minPrice-maxPrice
  { key: 'bhk', options: ['1', '2', '3'] },
  { key: 'furnishing', options: ['furnished', 'semi_furnished', 'unfurnished'] },
  { key: 'property', options: ['houses-rent', 'flats-rent'] }, // independent house / flat (a subcategory)
  { key: 'postedBy', options: ['owner', 'broker'] },
];

export const SORTS = ['newest', 'price_asc', 'price_desc'];

/** Room availability badge colours (Full ads are never listed, but still open from a link). */
export const AVAILABILITY_TONE = {
  available: 'bg-emerald-50 text-emerald-800 ring-emerald-600/20',
  few_left: 'bg-amber-50 text-amber-800 ring-amber-600/20',
  full: 'bg-red-50 text-red-700 ring-red-600/20',
};

/** What kind of room it is (housing.row.types.*): hostels by PG / sharing, rentals by their subcategory. */
const RENT_TYPES = {
  'single-rooms': 'single',
  'shared-rooms': 'shared',
  'flats-rent': 'flat',
  'houses-rent': 'house',
  'student-accommodation': 'student',
  'commercial-rent': 'commercial',
};
export function roomType(l) {
  const a = l.attributes ?? {};
  if ((l.displayCategory ?? l.category) === 'hostels') {
    if (['pg-accommodation', 'pg-hostels'].includes(l.subcategory)) return 'pg';
    return { single: 'single', shared: 'shared', both: 'singleShared' }[a.sharing] ?? null;
  }
  return RENT_TYPES[l.subcategory] ?? null;
}

export const HOUSING = {
  hostels: {
    key: 'hostels',
    category: 'hostels',
    path: '/hostels',
    icon: BedDouble,
    /** Tiles: each sets API parameters; `facilities` opens the filters at the facilities. */
    types: [
      { key: 'boys', photo: 'hs-boys', params: { hostelFor: 'boys' } },
      { key: 'girls', photo: 'hs-girls', params: { hostelFor: 'girls' } },
      { key: 'pg', photo: 'hs-pg', params: { subcategory: 'pg-accommodation' } },
      { key: 'student', photo: 'hs-student', params: { subcategory: 'student-hostels' } },
      { key: 'shared', photo: 'hs-shared', params: { sharing: 'shared' } },
      { key: 'facilities', photo: 'hs-facilities', opensFilters: 'facilities' },
    ],
    filters: HOSTEL_FILTERS,
    fallbackPhoto: 'hs-student',
  },
  rents: {
    key: 'rents',
    category: 'rooms',
    path: '/rents',
    icon: House,
    types: [
      { key: 'houses', photo: 'rn-house', params: { subcategory: 'houses-rent' } },
      { key: 'rooms', photo: 'rn-room', params: { subcategory: 'single-rooms' } },
      { key: 'shared', photo: 'rn-shared', params: { subcategory: 'shared-rooms' } },
      { key: 'flats', photo: 'rn-flat', params: { subcategory: 'flats-rent' } },
      { key: 'student', photo: 'rn-student', params: { subcategory: 'student-accommodation' } },
      { key: 'commercial', photo: 'rn-commercial', params: { subcategory: 'commercial-rent' } },
    ],
    filters: RENT_FILTERS,
    fallbackPhoto: 'rn-house',
  },
};

/** The chosen filters from the address: { key: value } (facilities: comma list). */
export function readFilters(config, searchParams) {
  const out = {};
  for (const f of config.filters) {
    const v = searchParams.get(f.key);
    if (!v) continue;
    if (f.multi) {
      const list = v.split(',').filter((x) => f.options.includes(x));
      if (list.length) out[f.key] = list.join(',');
    } else if (f.options.includes(v)) out[f.key] = v;
  }
  const sort = searchParams.get('sort');
  if (SORTS.includes(sort) && sort !== 'newest') out.sort = sort;
  return out;
}

/** API parameters for a screen: its category, the tile's parameters and the filters. */
export function toParams(config, type, filters) {
  const p = { category: config.category, ...(type?.params ?? {}) };
  for (const [k, v] of Object.entries(filters)) {
    if (k === 'rent') {
      const [min, max] = v.split('-');
      if (min && min !== '0') p.minPrice = min;
      if (max) p.maxPrice = max;
    } else if (k === 'property') p.subcategory = v;
    else p[k] = v;
  }
  return p;
}

/** How many filters are chosen (each facility counts once). */
export const countFilters = (filters) =>
  Object.entries(filters).reduce((n, [k, v]) => n + (k === 'sort' ? 0 : k === 'facilities' ? v.split(',').length : 1), 0);
