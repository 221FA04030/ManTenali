/**
 * What each business feature (a main category) offers on its listing screen.
 * Subcategories are never listed here: they always come from the category
 * data (GET /categories), so this file only decides which filters and sort
 * options make sense for a feature. Main categories not listed get DEFAULT;
 * the full directory (no main category chosen) gets DIRECTORY.
 *
 * - filters: "Show only" toggles in the Sort / Filter sheet (openNow, isVerified).
 * - sorts:   sort options, in order. "distance" appears only with Near me on;
 *            without it the server's default order ("newest") is offered first.
 * - kindFilter: the Food / Shop / Service choice (only where kinds are mixed).
 */
const ALL_FILTERS = ['openNow', 'isVerified'];
const ALL_SORTS = ['distance', 'rating', 'newest'];

const DEFAULT = Object.freeze({ filters: ALL_FILTERS, sorts: ['distance', 'rating'], kindFilter: false });
const DIRECTORY = Object.freeze({ filters: ALL_FILTERS, sorts: ALL_SORTS, kindFilter: true });

/** Keyed by main category slug (stable; ids differ per database). */
export const FEATURE_CONFIG = Object.freeze({
  'health-medical': { filters: ['openNow', 'isVerified'], sorts: ['distance', 'rating'], kindFilter: false },
  // Schools and colleges keep fixed timings; "open now" says little about them.
  education: { filters: ['isVerified'], sorts: ['distance', 'rating'], kindFilter: false },
  shopping: { filters: ['openNow', 'isVerified'], sorts: ['distance', 'rating'], kindFilter: false }, // Local Businesses
  'food-dining': { filters: ['openNow', 'isVerified'], sorts: ['distance', 'rating'], kindFilter: false },
  'home-repairs': { filters: ['openNow', 'isVerified'], sorts: ['distance', 'rating'], kindFilter: false },
  'vehicles-transport': { filters: ['openNow', 'isVerified'], sorts: ['distance', 'rating'], kindFilter: false },
  'other-services': { filters: ['openNow', 'isVerified'], sorts: ['distance', 'rating'], kindFilter: false },
});

/**
 * Services (/businesses?kind=service): local service providers, technicians,
 * mechanics and repair professionals only. Three groups, each a main category
 * in the data; `subs` are the subcategory slugs offered, in order. A group or
 * type missing from the data is simply not shown. Everything else of kind
 * "service" (lawyers, hotels, decorators...) stays out of this screen.
 */
export const SERVICES = Object.freeze({
  config: { filters: ['openNow', 'isVerified'], sorts: ['distance', 'rating'], kindFilter: false },
  groups: [
    {
      slug: 'home-repairs',
      labelKey: 'services.groups.home',
      subs: ['plumbers', 'electricians', 'ac-repair', 'fridge-repair', 'washing-machine-repair', 'tv-electronics-repair', 'ro-purifier-repair', 'carpenters', 'painters', 'repairs'],
    },
    {
      slug: 'vehicles-transport',
      labelKey: 'services.groups.vehicle',
      subs: [
        'car-repair', 'bike-repair', 'auto-mechanics', 'mechanics', 'car-ac-repair', 'tyre-puncture-repair', 'two-wheeler-puncture-repair',
        'vehicle-battery', 'vehicle-electrical', 'towing-breakdown', 'vehicle-washing', 'denting-painting',
      ],
    },
    {
      slug: 'other-services',
      labelKey: 'services.groups.other',
      subs: ['mobile-repair', 'computer-laptop-repair', 'locksmiths', 'pest-control', 'house-cleaning', 'other-repairs'],
    },
  ],
});

/** Services groups present in the category data: [{ main, labelKey, subs: [subcategory] }]. */
export function serviceGroups(tree) {
  return SERVICES.groups
    .map((g) => {
      const main = tree.find((m) => m.slug === g.slug);
      if (!main) return null;
      const subs = g.subs.map((slug) => main.children.find((c) => c.slug === slug)).filter(Boolean);
      return { main, labelKey: g.labelKey, subs };
    })
    .filter(Boolean);
}

/** The configuration for a main category (or the full directory when none is chosen). */
export function featureConfig(mainCategory) {
  if (!mainCategory) return DIRECTORY;
  return FEATURE_CONFIG[mainCategory.slug] ?? DEFAULT;
}

/** Sort options to show: distance only with Near me; otherwise the default order first. */
export function sortOptions(config, nearMe) {
  const sorts = config.sorts.filter((s) => s !== 'distance' || nearMe);
  const fallback = nearMe ? 'distance' : 'newest';
  return sorts.includes(fallback) ? sorts : [fallback, ...sorts];
}

/** Drops URL filters a feature does not offer (e.g. "open now" carried over into Education). */
export function allowedFilters(filters, config, nearMe) {
  const f = { ...filters };
  for (const key of ALL_FILTERS) if (!config.filters.includes(key)) delete f[key];
  if (!config.kindFilter) delete f.kind;
  if (f.sort && !sortOptions(config, nearMe).includes(f.sort)) delete f.sort;
  return f;
}

/**
 * Main categories whose feature was removed from the app (Food). Their listings
 * stay in the data and open from direct links and search, but the directory no
 * longer offers them as a category chip.
 */
export const HIDDEN_DIRECTORY_CATEGORIES = new Set(['food-dining']);
