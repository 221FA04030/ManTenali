import mongoose from 'mongoose';
import { Business, BUSINESS_STATUS, MAX_PHOTOS, NON_BLOCKING_STATUSES, FOOD_TYPES, FOOD_TYPE_ALIASES, foodTypeValues, dupKeys, normaliseName, phoneKey } from './businesses.model.js';
import * as categoriesService from '../categories/categories.service.js';
import * as usersService from '../users/users.service.js';
import { assertOwnImages } from '../media/media.service.js';
import { AppError } from '../../common/errors/index.js';
import { getPagination, buildMeta } from '../../common/utils/pagination.js';
import { generateUniqueSlug } from '../../common/utils/slug.js';
import { toPoint, fromPoint, kmToMeters, clampRadiusKm, distanceMeters } from '../../common/utils/geo.js';
import { matchFilter, relevance, rankPage, tokenize, CANDIDATE_LIMIT } from '../../common/utils/textSearch.js';
import { closingTime, isOpenAt, nextOpening, openNowFilter } from '../../common/utils/hours.js';
import { Favorite } from '../favorites/favorites.model.js';
import { escapeRegex } from '../../common/utils/validators.js';
import { getEnv } from '../../config/env.js';
import { listForModeration, moderationRow, markArchived, markRestored, unusedImageIds } from '../../common/utils/moderation.js';
import { can } from '../access/access.service.js';

const S = BUSINESS_STATUS;

// Paths under /businesses that must never become a slug.
const RESERVED_SLUGS = new Set(['mine', 'new', 'manage', 'admin', 'search', 'submissions', 'food-types']);

/** Identity/placement ("material") fields: owners may change them only before approval. */
const MATERIAL_FIELDS = ['name', 'categoryId', 'subcategoryId', 'kind', 'address', 'location'];
/** Statuses in which the owner may still edit material fields (not yet live). */
const OWNER_DRAFT_STATUSES = [S.DRAFT, S.PENDING, S.REJECTED];
/** Statuses that are "in progress" submissions of a user. */
const OPEN_SUBMISSION_STATUSES = [S.DRAFT, S.PENDING, S.REJECTED];

// maxOpen: unfinished drafts per person; maxPerDay: listings one person can publish in 24 hours (anti-spam).
export const SUBMISSION_LIMITS = Object.freeze({ maxOpen: 10, maxPerDay: 10 });

/**
 * Kind of a listing: every listing in the Food & Drinks main category is "food" (it has food
 * types and a menu); otherwise the kind given, or "service". (Shop came from Local Businesses,
 * which is retired; see categoriesService.RETIRED_MAIN_SLUGS.)
 */
const kindFor = (mainCategory, explicit) => (mainCategory?.slug === categoriesService.FOOD_MAIN_SLUG ? 'food' : (explicit ?? 'service'));

// description: a short summary on food cards; food.menu.items.price: the lowest menu price ("from ₹...").
const CARD_FIELDS =
  'name slug kind categoryId subcategoryId address location contact.phone contact.whatsapp photos isVerified isSeed ratingAvg ratingCount openingHours updatedAt priceRange description food.cuisines food.isVegFriendly food.menu.items.price';

/** The first sentence or so of a description, for a card. */
function shortText(text, max = 140) {
  const s = (text ?? '').replace(/\s+/g, ' ').trim();
  if (s.length <= max) return s || null;
  return `${s.slice(0, max - 1).replace(/\s+\S*$/, '')}…`;
}

/* ----------------------------- food (Step 4) ----------------------------- */

/** Card-level food summary (no menu, to keep list payloads small). */
function foodSummary(b) {
  if (b.kind !== 'food') return null;
  const prices = (b.food?.menu ?? []).flatMap((s) => (s.items ?? []).map((i) => i.price)).filter((p) => Number.isFinite(p));
  return {
    cuisines: b.food?.cuisines ?? [],
    isVegFriendly: Boolean(b.food?.isVegFriendly),
    fromPrice: prices.length ? Math.min(...prices) : null, // lowest price on the menu, when there is one
    summary: shortText(b.description),
  };
}

function foodDetail(b) {
  if (b.kind !== 'food') return null;
  return {
    cuisines: b.food?.cuisines ?? [],
    isVegFriendly: Boolean(b.food?.isVegFriendly),
    menu: (b.food?.menu ?? []).map((sec) => ({
      section: sec.section,
      items: sec.items.map(({ name, price, isVeg }) => ({ name, price, isVeg: Boolean(isVeg) })),
    })),
  };
}

/**
 * Apply price range and food details. Food details are only for businesses
 * of kind "food"; if a business stops being food, its food details are removed.
 */
function applyFoodFields(doc, input) {
  if (input.priceRange !== undefined) doc.priceRange = input.priceRange === null ? undefined : input.priceRange;
  if (input.food !== undefined) {
    if (doc.kind !== 'food') {
      throw AppError.validation('Cuisines and menus are only for food businesses.', [
        { field: 'body.food', message: 'Only for food businesses' },
      ]);
    }
    const current = doc.food ? { cuisines: doc.food.cuisines, isVegFriendly: doc.food.isVegFriendly, menu: doc.food.menu } : {};
    doc.food = { cuisines: [], isVegFriendly: false, menu: [], ...current, ...input.food };
  }
  if (doc.kind !== 'food' && doc.food) doc.food = undefined;
}

/** A food listing goes live only with at least one food type, so it appears under a Food & Drinks category. */
function assertFoodReady(doc) {
  if (doc.kind === 'food' && !(doc.food?.cuisines?.length > 0)) {
    throw AppError.validation('Choose what you serve.', [{ field: 'body.food.cuisines', message: 'Choose at least one food type' }]);
  }
}

const isAdmin = (user) => can(user, 'businesses.manage');
const isOwnerOf = (user, b) => Boolean(user && b.ownerId && String(b.ownerId) === String(user.id));

/* ----------------------------- DTOs ----------------------------- */

function toCard(b, categories, now) {
  return {
    id: String(b._id),
    slug: b.slug,
    name: b.name,
    kind: b.kind,
    category: categories.get(String(b.categoryId)) ?? null,
    subcategory: b.subcategoryId ? (categories.get(String(b.subcategoryId)) ?? null) : null,
    area: b.address?.area ?? null,
    addressLine: b.address?.line ?? null,
    location: fromPoint(b.location),
    ...(b.distanceM !== undefined ? { distanceM: Math.round(b.distanceM) } : {}),
    photo: b.photos?.[0] ?? null,
    isVerified: Boolean(b.isVerified),
    isSeed: Boolean(b.isSeed),
    ratingAvg: b.ratingAvg ?? 0,
    ratingCount: b.ratingCount ?? 0,
    isOpenNow: isOpenAt(b.openingHours, now),
    closesAt: closingTime(b.openingHours, now), // open now: until when
    nextOpen: nextOpening(b.openingHours, now), // closed now: { inDays, day, time } of the next opening
    ...(b.popularity !== undefined ? { popularity: b.popularity } : {}),
    contact: { phone: b.contact?.phone ?? null, whatsapp: b.contact?.whatsapp ?? null },
    priceRange: b.priceRange ?? null,
    food: foodSummary(b),
    updatedAt: b.updatedAt,
  };
}

/** Review trail: only for the owner (their own submission) and admins. */
function reviewFields(b) {
  return {
    status: b.status,
    submittedAt: b.submittedAt ?? null,
    reviewedAt: b.reviewedAt ?? null,
    rejectionReason: b.status === S.REJECTED ? (b.rejectionReason ?? null) : null,
  };
}

function toDetail(b, categories, user, { now = new Date(), includeReview = false } = {}) {
  const manage = isAdmin(user) || isOwnerOf(user, b);
  return {
    id: String(b._id),
    slug: b.slug,
    name: b.name,
    kind: b.kind,
    category: categories.get(String(b.categoryId)) ?? null,
    subcategory: b.subcategoryId ? (categories.get(String(b.subcategoryId)) ?? null) : null,
    description: b.description ?? '',
    tags: b.tags ?? [],
    address: { line: b.address.line, area: b.address.area, pincode: b.address.pincode ?? null },
    location: fromPoint(b.location),
    contact: {
      phone: b.contact?.phone ?? null,
      whatsapp: b.contact?.whatsapp ?? null,
      email: b.contact?.email ?? null,
      website: b.contact?.website ?? null,
    },
    openingHours: (b.openingHours ?? []).map(({ day, open, close, closed }) => ({
      day,
      open: open ?? null,
      close: close ?? null,
      closed: Boolean(closed),
    })),
    isOpenNow: isOpenAt(b.openingHours, now),
    photos: b.photos ?? [],
    priceRange: b.priceRange ?? null,
    food: foodDetail(b),
    isVerified: Boolean(b.isVerified),
    verifiedAt: b.verifiedAt ?? null,
    isSeed: Boolean(b.isSeed),
    ratingAvg: b.ratingAvg ?? 0,
    ratingCount: b.ratingCount ?? 0,
    updatedAt: b.updatedAt,
    createdAt: b.createdAt,
    // Management fields only for the owner or an admin.
    ...(manage ? { status: b.status, canManage: true } : { canManage: false }),
    ...(manage && includeReview ? reviewFields(b) : {}),
    ...(isAdmin(user) ? { ownerId: b.ownerId ? String(b.ownerId) : null } : {}),
  };
}

function toAdminRow(b, categories, users) {
  return {
    id: String(b._id),
    slug: b.slug,
    name: b.name,
    kind: b.kind,
    category: categories.get(String(b.categoryId)) ?? null,
    subcategory: b.subcategoryId ? (categories.get(String(b.subcategoryId)) ?? null) : null,
    area: b.address?.area ?? null,
    status: b.status,
    isVerified: Boolean(b.isVerified),
    isSeed: Boolean(b.isSeed),
    owner: b.ownerId ? (users.get(String(b.ownerId)) ?? { id: String(b.ownerId), name: null }) : null,
    submittedAt: b.submittedAt ?? null,
    reviewedAt: b.reviewedAt ?? null,
    rejectionReason: b.status === S.REJECTED ? (b.rejectionReason ?? null) : null,
    photo: b.photos?.[0] ?? null,
    updatedAt: b.updatedAt,
  };
}

async function categoryMapFor(items) {
  return categoriesService.getSummariesByIds(items.flatMap((b) => [b.categoryId, b.subcategoryId]));
}

/* ----------------------------- helpers ----------------------------- */

function cleanContact(contact) {
  if (!contact) return contact;
  return Object.fromEntries(Object.entries(contact).filter(([, v]) => v));
}

const dedupe = (tags) => [...new Set(tags.map((t) => t.trim()).filter(Boolean))];

async function slugFor(name) {
  return generateUniqueSlug(name, async (s) => RESERVED_SLUGS.has(s) || Boolean(await Business.exists({ slug: s })));
}

/** Owner must be an existing, active account; plain users are promoted to owner. */
async function prepareOwner(ownerId) {
  const owner = await usersService.assertUserExists(ownerId);
  if (owner.status === 'blocked') {
    throw AppError.validation('Blocked users cannot own a business.', [{ field: 'body.ownerId', message: 'User is blocked' }]);
  }
  await usersService.ensureOwnerRole(ownerId);
  return owner._id;
}

/**
 * Duplicate guard. A listing is a duplicate when
 *  - the same owner already lists the same (normalised) name in the same
 *    subcategory, or
 *  - anyone already lists the same name in the same area with the same phone.
 * Two people offering the same kind of service under different names or
 * numbers are not duplicates. Archived and rejected listings never block.
 * The same rules are unique indexes on the model (ownerDupKey, placeDupKey),
 * so two racing requests cannot both be saved; this check gives the clear
 * answer first and also covers listings saved before the keys existed.
 */
async function findDuplicate(candidate, excludeId) {
  const nameKey = normaliseName(candidate.name);
  const keys = dupKeys({ ...candidate, nameKey, status: candidate.status ?? S.PUBLISHED });
  const active = { status: { $nin: NON_BLOCKING_STATUSES } };
  const notSelf = excludeId ? { _id: { $ne: excludeId } } : {};
  const select = 'name slug status ownerId contact.phone';
  if (keys.ownerDupKey) {
    const subcategoryId = candidate.subcategoryId ?? candidate.categoryId;
    const mine = await Business.findOne({
      ...notSelf,
      $or: [
        { ownerDupKey: keys.ownerDupKey },
        { ...active, ownerDupKey: { $exists: false }, ownerId: candidate.ownerId, nameKey, subcategoryId },
      ],
    })
      .select(select)
      .lean();
    if (mine) return { kind: 'owner', doc: mine };
  }
  if (keys.placeDupKey) {
    const phone = phoneKey(candidate.contact?.phone);
    const area = String(candidate.address?.area ?? '').trim();
    const same = await Business.find({
      ...notSelf,
      $or: [
        { placeDupKey: keys.placeDupKey },
        { ...active, placeDupKey: { $exists: false }, nameKey, 'address.area': new RegExp(`^${escapeRegex(area)}$`, 'i') },
      ],
    })
      .select(select)
      .limit(20)
      .lean();
    const hit = same.find((b) => phoneKey(b.contact?.phone) === phone);
    if (hit) return { kind: 'place', doc: hit };
  }
  return null;
}

const DUPLICATE_MESSAGES = {
  owner: 'You have already listed this service.',
  place: 'This service is already listed with the same name, area and phone number.',
};

/** 409 with a pointer to the existing listing (only details the asker may see). */
function duplicateError(kind, doc, user) {
  const visible = doc && (doc.status === S.PUBLISHED || (user && String(doc.ownerId) === String(user.id)));
  return AppError.conflict(DUPLICATE_MESSAGES[kind], [
    {
      field: 'body.name',
      message: DUPLICATE_MESSAGES[kind],
      duplicate: kind,
      ...(visible ? { existing: { id: String(doc._id), slug: doc.slug, name: doc.name, status: doc.status } } : {}),
    },
  ]);
}

async function assertNoDuplicate(candidate, user, excludeId) {
  const dup = await findDuplicate(candidate, excludeId);
  if (dup) throw duplicateError(dup.kind, dup.doc, user);
}

/**
 * Save, turning a lost race on a duplicate key into the same clear 409.
 * A submissionKey clash is rethrown as is: the caller replays the saved listing.
 */
async function saveListing(doc, user) {
  try {
    await doc.save();
  } catch (err) {
    if (err?.code !== 11000) throw err;
    const field = Object.keys(err.keyPattern ?? {}).find((k) => k !== 'ownerId') ?? '';
    if (field === 'submissionKey') throw err;
    const kind = field === 'ownerDupKey' ? 'owner' : 'place';
    const existing = await Business.findOne({ [field]: doc[field], _id: { $ne: doc._id } }).select('name slug status ownerId').lean();
    throw duplicateError(kind, existing, user);
  }
}

/** Anti-spam: how many listings one person can publish in 24 hours. */
async function assertDailyLimit(userId, excludeId) {
  const filter = { ownerId: userId, submittedAt: { $gte: new Date(Date.now() - 24 * 60 * 60 * 1000) }, status: S.PUBLISHED };
  if (excludeId) filter._id = { $ne: excludeId };
  if ((await Business.countDocuments(filter)) >= SUBMISSION_LIMITS.maxPerDay) {
    throw AppError.conflict(`You can add up to ${SUBMISSION_LIMITS.maxPerDay} listings a day. Please try again tomorrow.`);
  }
}

async function loadForWrite(id) {
  const doc = await Business.findById(id);
  if (!doc) throw AppError.notFound('Business not found.');
  return doc;
}

/** Non-admins: the business must exist and be theirs; otherwise 404 (no ID probing). */
async function loadOwnForWrite(user, id) {
  const doc = await Business.findById(id);
  if (!doc || doc.status === S.ARCHIVED || !isOwnerOf(user, doc)) throw AppError.notFound('Business not found.');
  return doc;
}

/* ----------------------------- public reads ----------------------------- */

/**
 * The one rule for what the public may see: published (approved) listings,
 * outside the retired main categories (Food & Dining, Local Businesses; see
 * categoriesService.RETIRED_MAIN_SLUGS). Lists, search, suggestions, detail
 * pages, Saved, offers and reviews all start from this.
 */
async function publicFilter(extra = {}) {
  const { retiredMainIds } = await categoriesService.businessCategoryRules();
  return { status: S.PUBLISHED, ...(retiredMainIds.length ? { categoryId: { $nin: retiredMainIds } } : {}), ...extra };
}

/** Whether a business may be shown publicly (published and not in a retired category). */
async function isPublic(b) {
  if (b.status !== S.PUBLISHED) return false;
  const { retiredMainIds } = await categoriesService.businessCategoryRules();
  return !retiredMainIds.some((id) => String(id) === String(b.categoryId));
}

/**
 * A category id matches a business when it is its main category OR its
 * subcategory (so "Hospitals" works as a section as well as "Health &
 * Medical"). Search uses the same rule for categories found by name.
 */
function categoryCondition(ids) {
  const list = ids.map((id) => new mongoose.Types.ObjectId(id));
  return list.length === 1
    ? { $or: [{ categoryId: list[0] }, { subcategoryId: list[0] }] }
    : { $or: [{ categoryId: { $in: list } }, { subcategoryId: { $in: list } }] };
}

/**
 * The chosen area: listings in that area, plus every listing of a town-wide
 * category (Health & Medical: a hospital in another part of Tenali still
 * serves you). Used by the list and by search, so both agree.
 */
async function areaCondition(area) {
  const { townWideMainIds } = await categoriesService.businessCategoryRules();
  if (!townWideMainIds.length) return { cond: { 'address.area': area }, townWide: false };
  return { cond: { $or: [{ 'address.area': area }, { categoryId: { $in: townWideMainIds } }] }, townWide: true };
}

/** CARD_FIELDS as an aggregation projection (first photo only, like .slice('photos', 1)). */
const CARD_PROJECTION = Object.fromEntries(CARD_FIELDS.split(/\s+/).filter(Boolean).map((f) => [f, f === 'photos' ? { $slice: ['$photos', 1] } : 1]));

/**
 * "Most popular": how many people saved the listing plus how many reviewed it, counted
 * live from the saves (no stored counter to drift or backfill). Aggregation stages that
 * add `popularity` to each business.
 */
const POPULARITY_STAGES = [
  {
    $lookup: {
      from: Favorite.collection.name,
      let: { id: '$_id' },
      pipeline: [{ $match: { $expr: { $and: [{ $eq: ['$targetType', 'business'] }, { $eq: ['$targetId', '$$id'] }] } } }, { $count: 'n' }],
      as: 'saves',
    },
  },
  { $addFields: { popularity: { $add: [{ $ifNull: [{ $first: '$saves.n' }, 0] }, { $ifNull: ['$ratingCount', 0] }] } } },
  { $project: { saves: 0 } },
];
const POPULAR_SORT = { popularity: -1, ratingAvg: -1, ratingCount: -1 };

/** FR-BUS-1/2: published (approved) businesses only, with filters, distance, pagination. */
export async function listPublic(query, now = new Date()) {
  const { page, limit, skip } = getPagination(query);
  const filter = await publicFilter();
  const and = [];
  if (query.categoryId) and.push(categoryCondition([query.categoryId]));
  else if (query.categoryIds?.length) and.push(categoryCondition(query.categoryIds));
  if (query.subcategoryId) filter.subcategoryId = new mongoose.Types.ObjectId(query.subcategoryId);
  if (query.kind) filter.kind = query.kind;
  if (query.foodType) {
    filter.kind = 'food';
    filter['food.cuisines'] = { $in: [query.foodType].flat().flatMap(foodTypeValues) };
  }
  if (query.veg) filter['food.isVegFriendly'] = true;
  if (query.priceRange) filter.priceRange = query.priceRange;
  // In-page search on a feature list (Hospitals, Schools...): same word matching as search.
  // A business also matches when its category's name does ("plumber" finds the Plumbers).
  const words = query.q ? tokenize(query.q) : [];
  if (words.length) {
    const cats = await categoriesService.findMatching('business', words);
    const ids = cats.map((c) => new mongoose.Types.ObjectId(c.id));
    const alsoMatch = ids.length ? [{ categoryId: { $in: ids } }, { subcategoryId: { $in: ids } }] : [];
    and.push(matchFilter(words, SEARCH_FIELDS, { alsoMatch }));
  }
  // With Near me on, distance decides; otherwise the chosen area (town-wide categories: that area first).
  const nearMe = query.lat !== undefined && query.lng !== undefined;
  let areaFirst = null;
  if (query.area && !nearMe) {
    const { cond, townWide } = await areaCondition(query.area);
    and.push(cond);
    if (townWide) areaFirst = query.area;
  }
  if (query.isVerified !== undefined) filter.isVerified = query.isVerified;
  if (query.openNow) Object.assign(filter, openNowFilter(now));
  if (and.length) filter.$and = and;

  let items;
  let total;
  if (nearMe) {
    const sort =
      query.sort === 'rating'
        ? { ratingAvg: -1, ratingCount: -1, distanceM: 1 }
        : query.sort === 'popular'
          ? { ...POPULAR_SORT, distanceM: 1 }
          : query.sort === 'newest'
            ? { updatedAt: -1 }
            : { distanceM: 1 };
    const [result] = await Business.aggregate([
      {
        $geoNear: {
          near: toPoint(query.lat, query.lng),
          distanceField: 'distanceM',
          maxDistance: kmToMeters(clampRadiusKm(query.radiusKm)),
          spherical: true,
          key: 'location',
          query: filter,
        },
      },
      ...(query.sort === 'popular' ? POPULARITY_STAGES : []),
      { $sort: sort },
      { $facet: { items: [{ $skip: skip }, { $limit: limit }], total: [{ $count: 'n' }] } },
    ]);
    items = result.items;
    total = result.total[0]?.n ?? 0;
  } else {
    const popular = query.sort === 'popular';
    const sort = query.sort === 'rating' ? { ratingAvg: -1, ratingCount: -1, _id: 1 } : popular ? { ...POPULAR_SORT, _id: 1 } : { updatedAt: -1, _id: 1 };
    const page$ =
      areaFirst || popular
        ? // The chosen area's listings first (town-wide categories), each part in the chosen order.
          Business.aggregate([
            { $match: filter },
            ...(popular ? POPULARITY_STAGES : []),
            ...(areaFirst ? [{ $addFields: { inArea: { $cond: [{ $eq: ['$address.area', areaFirst] }, 1, 0] } } }] : []),
            { $sort: areaFirst ? { inArea: -1, ...sort } : sort },
            { $skip: skip },
            { $limit: limit },
            { $project: { ...CARD_PROJECTION, ...(popular ? { popularity: 1 } : {}) } },
          ])
        : Business.find(filter).select(CARD_FIELDS).slice('photos', 1).sort(sort).skip(skip).limit(limit).lean();
    [items, total] = await Promise.all([page$, Business.countDocuments(filter)]);
  }

  const categories = await categoryMapFor(items);
  return { items: items.map((b) => toCard(b, categories, now)), meta: buildMeta({ page, limit, total }) };
}

/**
 * Food & Drinks: how many published food businesses serve each food type (a listing with
 * older cuisines counts under the types they are shown under, once per type).
 */
export async function foodTypeCounts() {
  const groups = await Business.aggregate([
    { $match: await publicFilter({ kind: 'food' }) },
    { $group: { _id: '$food.cuisines', n: { $sum: 1 } } },
  ]);
  const counts = Object.fromEntries(FOOD_TYPES.map((t) => [t, 0]));
  for (const { _id: cuisines, n } of groups) {
    const types = new Set();
    for (const c of cuisines ?? []) {
      if (counts[c] !== undefined) types.add(c);
      for (const [type, aliases] of Object.entries(FOOD_TYPE_ALIASES)) if (aliases.includes(c)) types.add(type);
    }
    for (const t of types) counts[t] += n;
  }
  return { types: FOOD_TYPES.map((key) => ({ key, count: counts[key] })) };
}

/* ----------------------------- search (Step 8) ----------------------------- */

const SEARCH_FIELDS = ['name', 'tags', 'description', 'address.area'];

/**
 * FR-SRCH-1/2: published businesses matching every query word (name, tags,
 * description, area, cuisines) or whose main/sub category matches the query.
 * Optional area / near-me filter; relevance or distance order. Same card shape
 * as the business list. `categoryIds` come from categoriesService.findMatching.
 */
export async function searchPublic({ tokens, fuzzy = false, query = '', categoryIds = [], area, lat, lng, radiusKm, sort, page = 1, limit = 20 }, now = new Date()) {
  const catIds = categoryIds.map((id) => new mongoose.Types.ObjectId(id));
  const alsoMatch = catIds.length ? [{ categoryId: { $in: catIds } }, { subcategoryId: { $in: catIds } }] : [];
  const filter = await publicFilter(matchFilter(tokens, SEARCH_FIELDS, { fuzzy, alsoMatch }));
  const here = lat !== undefined && lng !== undefined ? { lat, lng } : null;
  // Same area rule as the list (town-wide categories are never hidden by the area).
  if (area && !here) filter.$and = [...(filter.$and ?? []), (await areaCondition(area)).cond];
  if (here) filter.location = { $geoWithin: { $centerSphere: [[lng, lat], kmToMeters(clampRadiusKm(radiusKm)) / 6_378_100] } };

  const candidates = await Business.find(filter)
    .select(`${CARD_FIELDS} tags description`)
    .slice('photos', 1)
    .sort({ isVerified: -1, ratingAvg: -1, updatedAt: -1, _id: 1 })
    .limit(CANDIDATE_LIMIT)
    .lean();
  const catSet = new Set(catIds.map(String));
  const rows = candidates.map((b, order) => ({
    b,
    order,
    distanceM: here && b.location ? distanceMeters(here, fromPoint(b.location)) : undefined,
    score: relevance(
      tokens,
      {
        primary: b.name,
        secondary: [...(b.tags ?? []), b.description, b.address?.area],
        categoryMatch: catSet.has(String(b.categoryId)) || catSet.has(String(b.subcategoryId)),
      },
      { fuzzy, query },
    ),
  }));
  const ranked = rankPage(rows, { page, limit, byDistance: sort === 'distance' && Boolean(here) });
  const items = ranked.page.map((r) => ({ ...r.b, ...(r.distanceM !== undefined ? { distanceM: r.distanceM } : {}) }));
  const categories = await categoryMapFor(items);
  return { items: items.map((b) => toCard(b, categories, now)), total: ranked.total, capped: ranked.capped };
}

/** FR-SRCH-3: names of published businesses for autocomplete (word-start match). */
export async function suggestNames(tokens, { limit = 5 } = {}) {
  if (!tokens.length) return [];
  const items = await Business.find(await publicFilter(matchFilter(tokens, ['name'])))
    .select('name slug address.area')
    .sort({ isVerified: -1, ratingAvg: -1, name: 1 })
    .limit(limit)
    .lean();
  return items.map((b) => ({ id: String(b._id), name: b.name, slug: b.slug, area: b.address?.area ?? null }));
}

/**
 * FR-BUS-3: detail by slug. Published is public; owners see their own
 * non-archived listing in any status; admins see everything. Everyone else
 * gets 404 (not 403) so pending/rejected listings are never revealed.
 * Review notes are not included here (see getMine / adminGetSubmission).
 */
export async function getBySlug(slug, user, now = new Date()) {
  const b = await Business.findOne({ slug }).lean();
  if (!b) throw AppError.notFound('Business not found.');
  const isPublicNow = await isPublic(b);
  if (!isPublicNow) {
    const ownerCanSee = isOwnerOf(user, b) && b.status !== S.ARCHIVED;
    if (!isAdmin(user) && !ownerCanSee) throw AppError.notFound('Business not found.');
  }
  // `isPublic` uses the full public rule (published AND not in a retired category), the same one
  // reviews and offers use: the page shows those sections only when it is true. "published" alone
  // is not enough (a published listing in a retired category is not public).
  return { ...toDetail(b, await categoryMapFor([b]), user, { now }), isPublic: isPublicNow };
}

/* ----------------------------- my businesses ----------------------------- */

/** "My Businesses": every non-archived listing the caller owns, any status. */
export async function listMine(user) {
  const items = await Business.find({ ownerId: user.id, status: { $ne: S.ARCHIVED } })
    .sort({ updatedAt: -1 })
    .limit(100)
    .lean();
  const categories = await categoryMapFor(items);
  return items.map((b) => toAdminRow(b, categories, new Map()));
}

/** One of the caller's own listings, with status and rejection reason (for editing). */
export async function getMine(user, id) {
  const b = await Business.findOne({ _id: id, ownerId: user.id, status: { $ne: S.ARCHIVED } }).lean();
  if (!b) throw AppError.notFound('Business not found.');
  return toDetail(b, await categoryMapFor([b]), user, { includeReview: true });
}

/**
 * A signed-in user adds their own service. With `submit` it goes live at once
 * (no admin approval) and the submitter becomes its owner; without, it is a
 * draft. The server sets owner, status and audit fields - nothing of that is
 * accepted from the client.
 *
 * `submissionKey` (one per filled-in form) makes the call safe to repeat: a
 * double click or a network retry returns the listing already saved, with
 * `created: false`, instead of saving it twice.
 */
export async function submitBusiness(user, input) {
  const replay = async () => {
    if (!input.submissionKey) return null;
    const saved = await Business.findOne({ ownerId: user.id, submissionKey: input.submissionKey }).lean();
    return saved ? { business: toDetail(saved, await categoryMapFor([saved]), user, { includeReview: true }), created: false } : null;
  };
  const earlier = await replay();
  if (earlier) return earlier;
  const openCount = await Business.countDocuments({ ownerId: user.id, status: { $in: OPEN_SUBMISSION_STATUSES } });
  if (!input.submit && openCount >= SUBMISSION_LIMITS.maxOpen) {
    throw AppError.conflict('You have too many unfinished drafts. Finish or delete some first.');
  }
  if (input.submit) await assertDailyLimit(user.id);
  const { category, subcategory } = await categoriesService.assertCategoryPair(input.categoryId, input.subcategoryId);
  try {
    await assertNoDuplicate({ ...input, ownerId: user.id }, user);
  } catch (err) {
    // A copy of this very request saved it a moment ago: answer with that listing.
    const same = await replay();
    if (same) return same;
    throw err;
  }

  const now = new Date();
  const doc = new Business({
    name: input.name,
    slug: await slugFor(input.name),
    categoryId: input.categoryId,
    subcategoryId: input.subcategoryId,
    kind: kindFor(category, input.kind),
    description: input.description,
    tags: input.tags ? dedupe(input.tags) : [],
    address: { ...input.address, pincode: input.address.pincode || undefined },
    location: toPoint(input.location.lat, input.location.lng),
    contact: cleanContact(input.contact) ?? {},
    openingHours: input.openingHours ?? [],
    photos: assertOwnImages(input.photos ?? [], 'business_photo', { max: MAX_PHOTOS }),
    ownerId: user.id,
    createdBy: user.id,
    submissionKey: input.submissionKey,
    status: input.submit ? S.PUBLISHED : S.DRAFT,
    submittedAt: input.submit ? now : undefined,
  });
  applyFoodFields(doc, input);
  if (input.submit) assertFoodReady(doc);
  try {
    await saveListing(doc, user);
  } catch (err) {
    // Two copies of the same request raced: return the one that won.
    const same = await replay();
    if (same) return same;
    throw err;
  }
  if (input.submit) await prepareOwner(user.id);
  return {
    business: toDetail(doc.toObject(), new Map([[String(category.id), category], [String(subcategory.id), subcategory]]), user, { includeReview: true }),
    created: true,
  };
}

/**
 * Publish the owner's draft (or a listing an admin rejected before approval
 * was retired). Publishing twice is harmless: a live listing is returned as is.
 */
export async function submitForReview(user, id) {
  const doc = await loadOwnForWrite(user, id);
  if (doc.status === S.PUBLISHED) return toDetail(doc.toObject(), await categoryMapFor([doc]), user, { includeReview: true });
  if (![S.DRAFT, S.REJECTED, S.PENDING].includes(doc.status)) {
    throw AppError.conflict('Only a draft can be published.');
  }
  assertFoodReady(doc);
  await assertDailyLimit(user.id, doc._id);
  await assertNoDuplicate(doc.toObject(), user, doc._id);
  doc.status = S.PUBLISHED;
  doc.submittedAt = new Date();
  doc.rejectionReason = undefined;
  await saveListing(doc, user);
  await prepareOwner(user.id);
  return toDetail(doc.toObject(), await categoryMapFor([doc]), user, { includeReview: true });
}

/* ----------------------------- updates ----------------------------- */

async function applyCategoryChange(doc, input) {
  if (input.categoryId === undefined && input.subcategoryId === undefined) return;
  const categoryId = input.categoryId ?? doc.categoryId;
  const subcategoryId = input.subcategoryId ?? doc.subcategoryId;
  const { category } = await categoriesService.assertCategoryPair(categoryId, subcategoryId);
  doc.categoryId = categoryId;
  doc.subcategoryId = subcategoryId;
  // Self-submitted listings follow their main category unless a kind is given.
  if (input.kind === undefined && input.categoryId !== undefined && doc.submittedAt) {
    doc.kind = kindFor(category, undefined);
  }
}

function applyCommonFields(doc, input) {
  if (input.name !== undefined) doc.name = input.name; // slug is permanent
  if (input.kind !== undefined) doc.kind = input.kind;
  if (input.description !== undefined) doc.description = input.description;
  if (input.tags !== undefined) doc.tags = dedupe(input.tags);
  if (input.address !== undefined) doc.address = { ...input.address, pincode: input.address.pincode || undefined };
  if (input.location !== undefined) doc.location = toPoint(input.location.lat, input.location.lng);
  if (input.contact !== undefined) doc.contact = cleanContact(input.contact);
  if (input.openingHours !== undefined) doc.openingHours = input.openingHours;
  if (input.photos !== undefined) doc.photos = assertOwnImages(input.photos, 'business_photo', { max: MAX_PHOTOS });
}

/**
 * FR-BUS-4/5 + submissions:
 * - admins edit anything;
 * - owners edit their own listing: everything while it is draft, pending or
 *   rejected; once approved (published/hidden) only description, tags,
 *   contact, hours and photos - material changes need an admin.
 */
export async function updateBusiness(user, id, input) {
  const admin = isAdmin(user);
  const doc = admin ? await loadForWrite(id) : await loadOwnForWrite(user, id);

  if (!admin) {
    if (!OWNER_DRAFT_STATUSES.includes(doc.status)) {
      const blocked = MATERIAL_FIELDS.filter((f) => input[f] !== undefined);
      if (blocked.length) {
        throw AppError.forbidden(`This listing is approved. Ask an admin to change: ${blocked.join(', ')}.`);
      }
    }
    // Self-submitted listings must keep a contact phone.
    if (input.contact !== undefined && !input.contact.phone && doc.submittedAt) {
      throw AppError.validation('A contact phone is required.', [{ field: 'body.contact.phone', message: 'Required' }]);
    }
  }

  await applyCategoryChange(doc, input);
  applyCommonFields(doc, input);
  applyFoodFields(doc, input);
  // Going live (an admin publishing it) needs a food type; edits to a live listing do not.
  if (admin && input.status === S.PUBLISHED && doc.status !== S.PUBLISHED) assertFoodReady(doc);
  if (admin) {
    if (input.status !== undefined) doc.status = input.status;
    if (input.ownerId !== undefined) doc.ownerId = input.ownerId === null ? undefined : await prepareOwner(input.ownerId);
  }
  const identityChanged = ['name', 'address', 'contact', 'categoryId', 'subcategoryId', 'ownerId', 'status'].some((f) => doc.isModified(f));
  if (identityChanged) await assertNoDuplicate(doc.toObject(), user, doc._id);

  await saveListing(doc, user);
  return toDetail(doc.toObject(), await categoryMapFor([doc]), user, { includeReview: !admin });
}

/* ----------------------------- admin ----------------------------- */

/** Admin: every business, any status, searchable. */
export async function adminList({ q, status, ownerId, page, limit }) {
  const p = getPagination({ page, limit });
  const filter = {};
  if (status) filter.status = status;
  if (ownerId) filter.ownerId = ownerId;
  if (q) filter.name = new RegExp(escapeRegex(q), 'i');
  const [items, total] = await Promise.all([
    Business.find(filter).sort({ updatedAt: -1 }).skip(p.skip).limit(p.limit).lean(),
    Business.countDocuments(filter),
  ]);
  const [categories, owners] = await Promise.all([
    categoryMapFor(items),
    usersService.getSummariesByIds(items.map((b) => b.ownerId).filter(Boolean)),
  ]);
  return { items: items.map((b) => toAdminRow(b, categories, owners)), meta: buildMeta({ ...p, total }) };
}

/** Admin review queue: self-submitted listings by review status (oldest pending first). */
export async function adminSubmissions({ status, q, page, limit }) {
  const p = getPagination({ page, limit });
  const filter = { submittedAt: { $exists: true }, status };
  if (q) filter.name = new RegExp(escapeRegex(q), 'i');
  const sort = status === S.PENDING ? { submittedAt: 1 } : { reviewedAt: -1, updatedAt: -1 };
  const [items, total] = await Promise.all([
    Business.find(filter).sort(sort).skip(p.skip).limit(p.limit).lean(),
    Business.countDocuments(filter),
  ]);
  const [categories, owners] = await Promise.all([
    categoryMapFor(items),
    usersService.getSummariesByIds(items.map((b) => b.ownerId).filter(Boolean)),
  ]);
  return { items: items.map((b) => toAdminRow(b, categories, owners)), meta: buildMeta({ ...p, total }) };
}

/** Admin: full submission with submitter and reviewer. */
export async function adminGetSubmission(admin, id) {
  const b = await Business.findById(id).lean();
  if (!b) throw AppError.notFound('Business not found.');
  const users = await usersService.getSummariesByIds([b.ownerId, b.reviewedBy].filter(Boolean));
  return {
    ...toDetail(b, await categoryMapFor([b]), admin),
    ...reviewFields(b),
    owner: b.ownerId ? (users.get(String(b.ownerId)) ?? null) : null,
    reviewedBy: b.reviewedBy ? (users.get(String(b.reviewedBy)) ?? { id: String(b.reviewedBy), name: null }) : null,
  };
}

/** Approve a pending submission: it goes live and the submitter becomes an owner. */
export async function approveSubmission(admin, id) {
  const doc = await loadForWrite(id);
  if (doc.status !== S.PENDING) throw AppError.conflict('Only pending submissions can be approved.');
  await categoriesService.assertCategoryPair(doc.categoryId, doc.subcategoryId);
  if (doc.ownerId) await prepareOwner(doc.ownerId);
  doc.status = S.PUBLISHED;
  doc.reviewedBy = admin.id;
  doc.reviewedAt = new Date();
  doc.rejectionReason = undefined;
  await doc.save();
  return adminGetSubmission(admin, id);
}

/** Reject a pending submission with a reason the owner can read. */
export async function rejectSubmission(admin, id, reason) {
  const doc = await loadForWrite(id);
  if (doc.status !== S.PENDING) throw AppError.conflict('Only pending submissions can be rejected.');
  doc.status = S.REJECTED;
  doc.rejectionReason = reason;
  doc.reviewedBy = admin.id;
  doc.reviewedAt = new Date();
  await doc.save();
  return adminGetSubmission(admin, id);
}

/** FR-BUS-4: admin creates a business (draft by default), optionally assigning an owner. */
export async function createBusiness(user, input) {
  const { category } = await categoriesService.assertCategoryPair(input.categoryId, input.subcategoryId);
  await assertNoDuplicate({ ...input, status: input.status ?? S.DRAFT }, user);
  const doc = new Business({
    name: input.name,
    slug: await slugFor(input.name),
    categoryId: input.categoryId,
    subcategoryId: input.subcategoryId,
    kind: kindFor(category, input.kind),
    description: input.description,
    tags: input.tags ? dedupe(input.tags) : [],
    address: { ...input.address, pincode: input.address.pincode || undefined },
    location: toPoint(input.location.lat, input.location.lng),
    contact: cleanContact(input.contact) ?? {},
    openingHours: input.openingHours ?? [],
    photos: assertOwnImages(input.photos ?? [], 'business_photo', { max: MAX_PHOTOS }),
    status: input.status ?? S.DRAFT,
    createdBy: user.id,
  });
  applyFoodFields(doc, input);
  if (doc.status === S.PUBLISHED) assertFoodReady(doc);
  if (input.ownerId) doc.ownerId = await prepareOwner(input.ownerId);
  await saveListing(doc, user);
  return toDetail(doc.toObject(), await categoryMapFor([doc]), user);
}

/** DELETE = soft delete (archive). Admin only. */
export async function archiveBusiness(id) {
  const doc = await loadForWrite(id);
  doc.status = S.ARCHIVED;
  await doc.save();
  return { id: String(doc._id), name: doc.name, status: doc.status };
}

/** FR-BUS-6: verify / unverify. Sample (seed) content can never be verified. */
export async function setVerified(id, isVerified) {
  const doc = await loadForWrite(id);
  if (isVerified && doc.isSeed) throw AppError.validation('Sample data cannot be marked verified.');
  if (isVerified && doc.status !== S.PUBLISHED) throw AppError.conflict('Only approved (published) businesses can be verified.');
  doc.isVerified = isVerified;
  doc.verifiedAt = isVerified ? new Date() : undefined;
  await doc.save();
  return { id: String(doc._id), name: doc.name, isVerified: doc.isVerified, verifiedAt: doc.verifiedAt ?? null };
}

/* ----------------------------- for other modules ----------------------------- */

/**
 * Used by offers (Step 5): the caller must own the business or be an admin.
 * Returns the business (lean).
 */
export async function assertCanManage(user, businessId) {
  const b = await Business.findById(businessId).lean();
  if (!b || b.status === S.ARCHIVED) throw AppError.notFound('Business not found.');
  if (!isAdmin(user) && !isOwnerOf(user, b)) throw AppError.forbidden('You can only manage your own business.');
  return b;
}

/**
 * Offers (Step 5), reviews (Step 9) and search (Step 8) MUST use this or
 * getPublishedIds: content of a business that is not approved/published
 * (draft, pending, rejected, hidden, archived) is never public.
 */
export async function assertPublished(businessId, field = 'body.businessId') {
  const b = await Business.findOne(await publicFilter({ _id: businessId })).lean();
  if (!b) throw AppError.validation('The business must be published.', [{ field, message: 'Business is not published' }]);
  return b;
}

export async function getPublishedIds(ids) {
  const found = await Business.find(await publicFilter({ _id: { $in: ids } })).select('_id').lean();
  return new Set(found.map((b) => String(b._id)));
}

/**
 * IDs of PUBLISHED businesses matching optional filters - lets other modules
 * (offers) filter by category, area or distance without copying business
 * data. `ids` restricts the search to those businesses.
 */
export async function findPublishedIds(args = {}) {
  return (await findPublished(args, '_id')).map((b) => b._id);
}

/**
 * Published businesses among `ids` matching the filters, as summary cards
 * (Map id -> { id, name, slug, area, photo, isVerified, isSeed }), so callers
 * that need both the ids and the cards make one database round trip, not two.
 */
export async function findPublishedSummaries(args = {}) {
  const items = await findPublished(args, 'name slug address.area photos isVerified isSeed');
  return new Map(items.map((b) => [String(b._id), toSummary(b)]));
}

const toSummary = (b) => ({ id: String(b._id), name: b.name, slug: b.slug, area: b.address?.area ?? null, photo: b.photos?.[0] ?? null, isVerified: b.isVerified, isSeed: b.isSeed });

async function findPublished({ ids, categoryId, subcategoryId, area, lat, lng, radiusKm } = {}, fields) {
  const filter = await publicFilter();
  const and = [];
  if (ids) filter._id = { $in: ids };
  if (categoryId) and.push(categoryCondition([categoryId]));
  if (subcategoryId) filter.subcategoryId = subcategoryId;
  if (area && !(lat !== undefined && lng !== undefined)) and.push((await areaCondition(area)).cond);
  if (and.length) filter.$and = and;
  if (lat !== undefined && lng !== undefined) {
    filter.location = {
      $geoWithin: { $centerSphere: [[lng, lat], kmToMeters(clampRadiusKm(radiusKm)) / 6_378_100] },
    };
  }
  const query = Business.find(filter).select(fields);
  if (fields.includes('photos')) query.slice('photos', 1);
  return query.lean();
}

/* ----------------------------- Step 9: reviews, favorites, reports ----------------------------- */

/**
 * Reviews own the rating (spec: "ratingAvg and ratingCount recalculated after
 * every review change"). Written without touching updatedAt, so a new review
 * doesn't make the listing look freshly updated.
 */
export async function setRating(businessId, { avg, count }) {
  await Business.updateOne({ _id: businessId }, { $set: { ratingAvg: avg, ratingCount: count } }, { timestamps: false });
}

/** Whether `user` owns this business (users can't review their own business). */
export async function isOwnedBy(businessId, userId) {
  return Boolean(await Business.exists({ _id: businessId, ownerId: userId }));
}

/** Published businesses as list cards, by id (Saved page). Missing or non-public ids are absent. */
export async function getPublicCardsByIds(ids, now = new Date()) {
  if (!ids.length) return new Map();
  const items = await Business.find(await publicFilter({ _id: { $in: ids } })).select(CARD_FIELDS).slice('photos', 1).lean();
  const categories = await categoryMapFor(items);
  return new Map(items.map((b) => [String(b._id), toCard(b, categories, now)]));
}

/**
 * Moderation view (reports): title, link, status and the responsible user
 * (the owner), any status. Map id -> { title, slug, status, isPublic, responsibleUserId }.
 */
export async function moderationInfo(ids) {
  if (!ids.length) return new Map();
  const items = await Business.find({ _id: { $in: ids } }).select('name slug status ownerId').lean();
  return new Map(
    items.map((b) => [
      String(b._id),
      { title: b.name, slug: b.slug, status: b.status, isPublic: b.status === S.PUBLISHED, responsibleUserId: b.ownerId ? String(b.ownerId) : null },
    ]),
  );
}

/** Step 10 metrics: published businesses, and how many were updated since `since` (listing freshness). */
export async function freshness(since) {
  const [total, fresh] = await Promise.all([
    Business.countDocuments({ status: S.PUBLISHED }),
    Business.countDocuments({ status: S.PUBLISHED, updatedAt: { $gte: since } }),
  ]);
  return { total, fresh };
}

/** Business ids by slug (used by the development sample seed). */
export async function getIdsBySlugs(slugs) {
  const found = await Business.find({ slug: { $in: slugs } }).select('_id slug').lean();
  return new Map(found.map((b) => [b.slug, b._id]));
}

/** Small summaries for cards in other modules (offers, favorites, events). */
export async function getSummariesByIds(ids, { publishedOnly = true } = {}) {
  const filter = publishedOnly ? await publicFilter({ _id: { $in: ids } }) : { _id: { $in: ids } };
  const items = await Business.find(filter).select('name slug address.area photos isVerified isSeed').slice('photos', 1).lean();
  return new Map(items.map((b) => [String(b._id), toSummary(b)]));
}

export async function countBySubcategory(categoryId) {
  return Business.countDocuments({ $or: [{ categoryId }, { subcategoryId: categoryId }] });
}

/**
 * Seed sample businesses (always isSeed, never verified). Idempotent by slug.
 * `categoryIdBySlug` maps a SUBcategory slug -> { id, parentId }.
 */
export async function seedBusinesses(list, categoryIdBySlug) {
  // Defence in depth: sample data never reaches production, whatever the caller.
  if (getEnv().isProduction) throw new Error('Sample data cannot be seeded in production.');
  let created = 0;
  for (const item of list) {
    if (await Business.exists({ slug: item.slug })) continue;
    const cat = categoryIdBySlug.get(item.categorySlug);
    if (!cat) continue;
    const ids = cat.parentId ? { categoryId: cat.parentId, subcategoryId: cat.id } : { categoryId: cat.id ?? cat };
    const { categorySlug: _c, lat, lng, ...rest } = item;
    await Business.create({ ...rest, ...ids, location: toPoint(lat, lng), isSeed: true, isVerified: false, status: S.PUBLISHED });
    created += 1;
  }
  return { created, skipped: list.length - created };
}

/**
 * One-off, idempotent migration for listings created before two-level
 * categories: when categoryId points at what is now a SUBcategory, move it to
 * subcategoryId and set categoryId to its main category. Also backfills the
 * duplicate-check key. dryRun=true only counts.
 */
export async function migrateCategoryReferences({ dryRun = true } = {}) {
  const docs = await Business.find({ $or: [{ subcategoryId: { $exists: false } }, { nameKey: { $exists: false } }] })
    .select('categoryId subcategoryId name nameKey')
    .lean();
  const parents = await categoriesService.getParentMap(docs.map((d) => d.categoryId));
  let remapped = 0;
  let keyed = 0;
  for (const d of docs) {
    const set = {};
    const parent = parents.get(String(d.categoryId));
    if (!d.subcategoryId && parent) {
      set.subcategoryId = d.categoryId;
      set.categoryId = new mongoose.Types.ObjectId(parent);
      remapped += 1;
    }
    if (!d.nameKey) {
      set.nameKey = normaliseName(d.name);
      keyed += 1;
    }
    if (!dryRun && Object.keys(set).length) await Business.updateOne({ _id: d._id }, { $set: set });
  }
  return { examined: docs.length, remapped, keyed, dryRun };
}

/* ----------------------------- admin moderation (archive / restore / delete) ----------------------------- */
const MOD = {
  hiddenStatus: S.HIDDEN,
  publicStatuses: [S.PUBLISHED],
  titleField: 'name',
  authorFields: ['ownerId', 'createdBy'],
  select: 'name slug status ownerId createdBy moderation createdAt updatedAt',
};
const RESTORABLE = [S.PUBLISHED, S.DRAFT, S.PENDING, S.REJECTED];
const modRow = (b) => ({ ...moderationRow(b, MOD), title: b.name, slug: b.slug });

/** Moderation dashboard rows, any status. */
export async function moderationRows(query) {
  const { items, total } = await listForModeration(Business, MOD, query);
  return { items: items.map(modRow), total };
}

/** Admin: take a listing off the website. Everything is kept and can be restored. */
export async function adminArchive(admin, id, reason) {
  const doc = await loadForWrite(id);
  markArchived(doc, { admin, reason, hiddenStatus: S.HIDDEN, fallbackStatus: S.PUBLISHED, removedStatuses: [S.ARCHIVED] });
  await doc.save();
  return modRow(doc.toObject());
}

export async function adminRestore(admin, id) {
  const doc = await loadForWrite(id);
  markRestored(doc, { hiddenStatus: S.HIDDEN, fallbackStatus: S.PUBLISHED, allowedStatuses: RESTORABLE });
  await saveListing(doc, admin);
  return modRow(doc.toObject());
}

/**
 * Admin: delete the listing record. The moderation module removes its offers,
 * reviews, saves and reports first. Returns the photo ids no other listing uses.
 */
export async function adminPurge(id) {
  const doc = await Business.findById(id).select('name photos').lean();
  if (!doc) throw AppError.notFound('Business not found.');
  await Business.deleteOne({ _id: doc._id });
  return { title: doc.name, images: await unusedImageIds(Business, 'photos.publicId', doc.photos.map((p) => p.publicId)) };
}
