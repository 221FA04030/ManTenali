import mongoose from 'mongoose';
import { Category, NESTED_TYPES } from './categories.model.js';
import { AppError } from '../../common/errors/index.js';
import { slugify } from '../../common/utils/slug.js';
import { tokenPattern } from '../../common/utils/textSearch.js';
import { caching } from '../../common/utils/cacheSwitch.js';
import { can } from '../access/access.service.js';

export function toDTO(c) {
  return {
    id: String(c._id),
    name: { en: c.name.en, te: c.name.te ?? null },
    slug: c.slug,
    type: c.type,
    parentId: c.parentId ? String(c.parentId) : null,
    icon: c.icon ?? null,
    sortOrder: c.sortOrder,
    isActive: c.isActive,
  };
}

/** Small summary embedded in other modules' responses. */
export const toSummary = (c) =>
  c ? { id: String(c._id), name: { en: c.name.en, te: c.name.te ?? null }, slug: c.slug, icon: c.icon ?? null } : null;

/* ----------------------------- in-memory category list ----------------------------- */

/**
 * Categories change rarely (admin edits) but are read by almost every public
 * request (lists, cards, Home). Keeping the whole set in memory for a minute
 * saves one database round trip per request. Every write in this module drops
 * the copy at once; another API instance sees a change within CATEGORY_TTL_MS.
 */
const CATEGORY_TTL_MS = 60_000;
let allCache = null; // { at, items, byId }
let allLoading = null;
let allGeneration = 0;

export function invalidateCategoryCache() {
  allGeneration += 1;
  allCache = null;
}

async function allCategories() {
  if (!caching.enabled) {
    const items = await Category.find({}).sort({ type: 1, sortOrder: 1, 'name.en': 1 }).lean();
    return { items, byId: new Map(items.map((c) => [String(c._id), c])) };
  }
  if (allCache && Date.now() - allCache.at < CATEGORY_TTL_MS) return allCache;
  if (!allLoading) {
    const gen = allGeneration;
    allLoading = Category.find({})
      .sort({ type: 1, sortOrder: 1, 'name.en': 1 })
      .lean()
      .then((items) => {
        const loaded = { at: Date.now(), items, byId: new Map(items.map((c) => [String(c._id), c])) };
        if (gen === allGeneration) allCache = loaded;
        return loaded;
      })
      .finally(() => {
        allLoading = null;
      });
  }
  return allLoading;
}

/* ----------------------------- business category rules ----------------------------- */

/**
 * Business main categories whose feature was removed from the app (Local
 * Businesses; Food & Dining came back as Food & Drinks). Their categories and listings stay in the
 * database untouched, but they are not offered publicly: not listed, not
 * matched by search, not accepted for new listings, and their businesses are
 * left out of every public read (see businessesService.publicFilter).
 * Taking a slug out of this list brings the feature back as it was.
 */
// Health & Medical was removed from the app in December 2026 (its hospitals and clinics are kept).
export const RETIRED_MAIN_SLUGS = Object.freeze(['shopping', 'health-medical']);

/** The main category of food businesses (Food & Drinks): its listings are of kind "food". */
export const FOOD_MAIN_SLUG = 'food-dining';

/**
 * Business main categories that serve the whole town (Health & Medical:
 * people go to a hospital anywhere in Tenali). The chosen area orders these
 * listings (that area first) instead of hiding the rest, in the list and in
 * search alike.
 */
// Kept for Health & Medical so the rule still applies if the category is brought back (it is retired above).
export const TOWN_WIDE_MAIN_SLUGS = Object.freeze(['health-medical']);

const businessMainIdsBySlug = (items, slugs) =>
  items.filter((c) => c.type === 'business' && !c.parentId && slugs.includes(c.slug)).map((c) => c._id);

/** True when a category is a retired business main category or one of its subcategories. */
function isRetired(c, byId) {
  if (!c || c.type !== 'business') return false;
  const main = c.parentId ? byId.get(String(c.parentId)) : c;
  return Boolean(main && !main.parentId && RETIRED_MAIN_SLUGS.includes(main.slug));
}

/** { retiredMainIds, townWideMainIds } as ObjectIds, from the in-memory category list. */
export async function businessCategoryRules() {
  const { items } = await allCategories();
  return {
    retiredMainIds: businessMainIdsBySlug(items, RETIRED_MAIN_SLUGS),
    townWideMainIds: businessMainIdsBySlug(items, TOWN_WIDE_MAIN_SLUGS),
  };
}

/** Load the category list into memory (server start-up warm-up). */
export async function warmCategoryCache() {
  await allCategories();
}

/**
 * Public: active categories of a type, as a flat list with parentId (clients
 * build the tree). Subcategories of an inactive main category are hidden too.
 * Admins may ask for inactive ones (management screen).
 */
export async function listCategories({ type, includeInactive }, user) {
  const admin = includeInactive && can(user, 'categories.manage');
  const { items: all, byId } = await allCategories(); // sorted by type, sortOrder, English name
  const items = all.filter((c) => (!type || c.type === type) && (admin || (c.isActive && !isRetired(c, byId))));
  if (admin) return items.map(toDTO);
  const activeIds = new Set(items.map((c) => String(c._id)));
  return items.filter((c) => !c.parentId || activeIds.has(String(c.parentId))).map(toDTO);
}

/** A parent must exist, be the same type, support nesting, and be a main category itself. */
async function assertValidParent(parentId, type) {
  if (!NESTED_TYPES.includes(type)) {
    throw AppError.validation('Only business categories can have subcategories.', [
      { field: 'body.parentId', message: 'Subcategories are only for business categories' },
    ]);
  }
  const parent = await Category.findById(parentId).lean();
  if (!parent || parent.type !== type || parent.parentId) {
    throw AppError.validation('Choose a valid main category.', [
      { field: 'body.parentId', message: 'Parent must be a main category of the same type' },
    ]);
  }
  return parent;
}

async function createCategoryWrite(input) {
  if (input.parentId) await assertValidParent(input.parentId, input.type);
  const slug = input.slug ?? slugify(input.name.en);
  if (await Category.exists({ type: input.type, slug })) {
    throw AppError.conflict('A category with this name already exists for this type.', [
      { field: 'body.slug', message: 'Slug already used for this type' },
    ]);
  }
  const created = await Category.create({ ...input, parentId: input.parentId ?? null, slug });
  return toDTO(created.toObject());
}

/**
 * Slug, type and parent never change after creation, so businesses that
 * reference a category keep a consistent main/sub pair. Admins organise with
 * names, icons, sortOrder and isActive (deactivate instead of delete).
 */
async function updateCategoryWrite(id, changes) {
  const set = {};
  const unset = {};
  for (const [k, v] of Object.entries(changes)) {
    if (k === 'name') {
      set['name.en'] = v.en;
      if (v.te) set['name.te'] = v.te;
      else unset['name.te'] = 1;
    } else if (v === null) unset[k] = 1;
    else set[k] = v;
  }
  const updated = await Category.findByIdAndUpdate(
    id,
    { ...(Object.keys(set).length ? { $set: set } : {}), ...(Object.keys(unset).length ? { $unset: unset } : {}) },
    { new: true, runValidators: true },
  ).lean();
  if (!updated) throw AppError.notFound('Category not found.');
  return toDTO(updated);
}

/**
 * Used by events/news before saving a categoryId: it must exist, be active
 * and belong to the right type.
 */
export async function assertActiveCategory(id, type, field = 'body.categoryId') {
  const category = await Category.findOne({ _id: id, type, isActive: true }).lean();
  if (!category) {
    throw AppError.validation('Choose a valid category.', [{ field, message: `Unknown or inactive ${type} category` }]);
  }
  return toSummary(category);
}

/**
 * Used by businesses: categoryId must be an active MAIN business category and
 * subcategoryId an active subcategory OF THAT main category.
 */
export async function assertCategoryPair(categoryId, subcategoryId) {
  const [main, sub] = await Promise.all([
    Category.findOne({ _id: categoryId, type: 'business', isActive: true, parentId: null }).lean(),
    Category.findOne({ _id: subcategoryId, type: 'business', isActive: true }).lean(),
  ]);
  const details = [];
  if (!main || RETIRED_MAIN_SLUGS.includes(main.slug)) details.push({ field: 'body.categoryId', message: 'Choose an active main category' });
  if (!sub || !sub.parentId) details.push({ field: 'body.subcategoryId', message: 'Choose an active subcategory' });
  else if (main && String(sub.parentId) !== String(main._id)) {
    details.push({ field: 'body.subcategoryId', message: 'Subcategory does not belong to the chosen main category' });
  }
  if (details.length) throw AppError.validation('Choose a valid category and subcategory.', details);
  return { category: toSummary(main), subcategory: toSummary(sub) };
}

export async function getSummariesByIds(ids) {
  const unique = [...new Set(ids.filter(Boolean).map(String))];
  if (!unique.length) return new Map();
  const { byId } = await allCategories();
  const out = new Map();
  const missing = [];
  for (const id of unique) {
    const c = byId.get(id);
    if (c) out.set(id, toSummary(c));
    else missing.push(id);
  }
  if (missing.length) {
    // Created on another instance since our copy was loaded.
    for (const c of await Category.find({ _id: { $in: missing } }).lean()) out.set(String(c._id), toSummary(c));
  }
  return out;
}

/**
 * Search (Step 8): ACTIVE categories of a type whose English or Telugu name
 * matches every query word (see common/utils/textSearch.js). Returns
 * { id, name, slug, parentId } ordered as the app lists them.
 */
export async function findMatching(type, tokens, { fuzzy = false, limit = 20 } = {}) {
  if (!tokens.length) return [];
  // Matched against the in-memory copy of all categories instead of a database query: search
  // asks this before it can search anything else, so a query here was a whole extra database
  // round trip per search. The word patterns are written to behave the same in JavaScript as in
  // MongoDB (common/utils/textSearch.js); the copy is in the same order (sortOrder, name.en).
  const { items, byId } = await allCategories();
  const patterns = tokens.map((t) => new RegExp(tokenPattern(t, { fuzzy }), 'i'));
  const matches = (c) => patterns.every((rx) => rx.test(c.name?.en ?? '') || rx.test(c.name?.te ?? ''));
  return items
    .filter((c) => c.type === type && c.isActive === true && matches(c))
    .slice(0, limit)
    .filter((c) => !isRetired(c, byId))
    .map((c) => ({ ...toSummary(c), parentId: c.parentId ? String(c.parentId) : null }));
}

/** Resolve a category slug (used by seed and friendly list filters). */
export async function findIdBySlug(type, slug) {
  const c = await Category.findOne({ type, slug }).select('_id').lean();
  return c ? c._id : null;
}

/** For data migrations: { id -> parentId|null } for the given category ids. */
export async function getParentMap(ids) {
  const items = await Category.find({ _id: { $in: ids } }).select('parentId').lean();
  return new Map(items.map((c) => [String(c._id), c.parentId ? String(c.parentId) : null]));
}

async function setActiveWrite(id, isActive) {
  await Category.updateOne({ _id: id }, { $set: { isActive } });
}

/**
 * Seed flat (event/news) categories. Idempotent: existing (type, slug) pairs
 * are left untouched so admin edits are never overwritten.
 */
async function seedCategoriesWrite(list) {
  let created = 0;
  for (const item of list) {
    const res = await Category.updateOne(
      { type: item.type, slug: item.slug },
      { $setOnInsert: { ...item, parentId: null, isActive: true } },
      { upsert: true },
    );
    if (res.upsertedCount) created += 1;
  }
  return { created, existing: list.length - created };
}

/**
 * Seed the two-level business tree. Idempotent and non-destructive:
 * - missing main categories and subcategories are created;
 * - an existing category that has NO parent yet (e.g. from the original flat
 *   seed) is attached to its main category - nothing else is changed;
 * - names, icons, order and active flags edited by admins are never overwritten.
 */
async function seedCategoryTreeWrite(tree) {
  const stats = { createdMain: 0, createdSub: 0, attached: 0 };
  for (const main of tree) {
    const mainRes = await Category.findOneAndUpdate(
      { type: 'business', slug: main.slug },
      {
        $setOnInsert: {
          type: 'business',
          slug: main.slug,
          name: main.name,
          icon: main.icon,
          sortOrder: main.sortOrder,
          parentId: null,
          isActive: true,
        },
      },
      { upsert: true, new: true, includeResultMetadata: true },
    );
    if (!mainRes.lastErrorObject?.updatedExisting) stats.createdMain += 1;
    const parentId = mainRes.value._id;

    for (const sub of main.children) {
      const res = await Category.updateOne(
        { type: 'business', slug: sub.slug },
        { $setOnInsert: { type: 'business', slug: sub.slug, name: sub.name, icon: sub.icon, sortOrder: sub.sortOrder, parentId, isActive: true } },
        { upsert: true },
      );
      if (res.upsertedCount) {
        stats.createdSub += 1;
        continue;
      }
      const attach = await Category.updateOne(
        { type: 'business', slug: sub.slug, parentId: null, _id: { $ne: parentId } },
        { $set: { parentId } },
      );
      stats.attached += attach.modifiedCount;
    }
  }
  return stats;
}

export const isValidObjectId = (id) => mongoose.isValidObjectId(id);

/* Every category write drops the in-memory copy (also when the write fails half-way). */
const invalidating = (fn) => async (...args) => {
  try {
    return await fn(...args);
  } finally {
    invalidateCategoryCache();
  }
};
export const createCategory = invalidating(createCategoryWrite);
export const updateCategory = invalidating(updateCategoryWrite);
export const setActive = invalidating(setActiveWrite);
export const seedCategories = invalidating(seedCategoriesWrite);
export const seedCategoryTree = invalidating(seedCategoryTreeWrite);
