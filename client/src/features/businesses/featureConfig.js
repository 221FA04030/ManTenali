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
  'home-repairs': { filters: ['isVerified'], sorts: ['distance', 'rating'], kindFilter: false },
});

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
