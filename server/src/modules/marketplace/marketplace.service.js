import mongoose from 'mongoose';
import { Listing, LISTING_STATUS as S, LISTING_DAYS, MAX_PHOTOS, LISTING_LIMITS } from './marketplace.model.js';
import {
  ATTRIBUTES,
  CATEGORY_BY_KEY,
  CONDITIONS,
  DECLARATIONS,
  LISTING_TYPES,
  MARKET_CATEGORIES,
  PRICE_UNITS,
  PROHIBITED_TERMS,
  SEPARATE_KEYS,
  categoryFilter,
  displayCategory,
} from './marketplace.categories.js';
import * as usersService from '../users/users.service.js';
import * as auditService from '../moderation/audit.service.js';
import { assertOwnImages } from '../media/media.service.js';
import { AppError } from '../../common/errors/index.js';
import { getPagination, buildMeta } from '../../common/utils/pagination.js';
import { escapeRegex } from '../../common/utils/validators.js';
import { tokenize, matchFilter, relevance, rankPage, CANDIDATE_LIMIT } from '../../common/utils/textSearch.js';
import { listForModeration, moderationRow, markArchived, markRestored, unusedImageIds } from '../../common/utils/moderation.js';
import { can } from '../access/access.service.js';
import * as notifications from '../notifications/notifications.service.js';
import { submissionCategory, submissionStatus } from './marketplace.submissions.js';

const DAY_MS = 86_400_000;
/** City stored on new ads when none is given (Vadlamudi is in Guntur district). Older ads keep theirs. */
const DEFAULT_CITY = 'Guntur';
/** "Near you" without a chosen area: on and around the Vignan campus (the app's area list). */
export const CAMPUS_AREAS = Object.freeze(['On campus', 'Hostels', 'Near campus', 'Vadlamudi']);
const RENEW_WINDOW_DAYS = 7;
const isAdmin = (user) => can(user, 'marketplace.manage');
const isOwner = (user, l) => Boolean(user && String(l.sellerId) === String(user.id));

/** Tell the seller about something that just happened to their ad (in-app notification). */
const notifySeller = (doc, type) =>
  notifications.notify(doc.sellerId, { type, listingId: doc._id, title: doc.title, category: submissionCategory(doc) });

/**
 * Save a status change only if nobody else changed the status since it was read
 * (two admins reviewing at once, or a seller editing while an admin approves):
 * the second writer gets 409 instead of silently overwriting the first decision.
 */
async function saveIfStatusUnchanged(doc, readStatus) {
  doc.$where = { status: readStatus };
  try {
    await doc.save();
  } catch (err) {
    if (err?.name === 'DocumentNotFoundError') throw AppError.conflict('This ad was changed by someone else just now. Reload and try again.');
    throw err;
  } finally {
    doc.$where = undefined;
  }
}

/* ----------------------------- categories ----------------------------- */

/** GET /marketplace/categories: everything the app needs to show categories and build the form. */
export function categoriesPayload() {
  return {
    categories: MARKET_CATEGORIES.map((c) => ({
      key: c.key,
      name: c.name,
      icon: c.icon,
      legacy: Boolean(c.legacy), // older town category: shown on its ads, never offered
      separate: Boolean(c.separate), // own screen (Hostels, Rents); not in the general marketplace
      listingTypes: c.listingTypes,
      condition: c.condition,
      noConditionFor: c.noConditionFor ?? [],
      attributes: c.attributes.map((key) => ({ key, ...ATTRIBUTES[key], when: c.when?.[key] ?? null })),
      required: c.required ?? [],
      requiredFor: c.requiredFor ?? {},
      priceUnits: c.priceUnits ?? null, // a category's own choice of price units (vehicle rent: per day or hour)
      minAgeMonths: c.minAgeMonths ?? {},
      declaration: c.declaration ?? null,
      declarationFor: c.declarationFor ?? null,
      subcategories: c.subcategories,
    })),
    conditions: CONDITIONS,
    priceUnits: PRICE_UNITS,
    declarations: DECLARATIONS,
    listingDays: LISTING_DAYS,
    maxPhotos: MAX_PHOTOS,
  };
}

/** Does attribute `key` apply to this subcategory and listing type? */
function applies(cat, key, subcategory, listingType) {
  const w = cat.when?.[key];
  if (!w) return true;
  if (w.subcategories && !w.subcategories.includes(subcategory)) return false;
  if (w.listingTypes && !w.listingTypes.includes(listingType)) return false;
  return true;
}

const field = (name) => `body.${name}`;
const invalid = (name, message) => AppError.validation(message, [{ field: field(name), message }]);

/** Clean and check the category details against the category's field list. */
function cleanAttributes(cat, subcategory, listingType, raw = {}) {
  const out = {};
  const details = [];
  for (const [key, value] of Object.entries(raw ?? {})) {
    if (!cat.attributes.includes(key) || !applies(cat, key, subcategory, listingType)) continue; // ignore what doesn't apply
    if (value === null || value === '' || value === undefined) continue;
    const def = ATTRIBUTES[key];
    if (def.type === 'text') {
      if (typeof value !== 'string') details.push({ field: field(`attributes.${key}`), message: 'Text expected' });
      else out[key] = value.trim().slice(0, def.max);
    } else if (def.type === 'enum') {
      if (!def.options.includes(value)) details.push({ field: field(`attributes.${key}`), message: `Use one of: ${def.options.join(', ')}` });
      else out[key] = value;
    } else if (def.type === 'multi') {
      if (!Array.isArray(value) || value.some((v) => !def.options.includes(v))) {
        details.push({ field: field(`attributes.${key}`), message: `Use any of: ${def.options.join(', ')}` });
      } else if (value.length) out[key] = def.options.filter((o) => value.includes(o)); // known order, no repeats
    } else {
      const n = Number(value);
      const intOk = def.type !== 'int' || Number.isInteger(n);
      if (!Number.isFinite(n) || !intOk || n < def.min || n > def.max) {
        details.push({ field: field(`attributes.${key}`), message: `Between ${def.min} and ${def.max}` });
      } else out[key] = n;
    }
  }
  const required = [
    ...(cat.required ?? []),
    ...Object.entries(cat.requiredFor ?? {})
      .filter(([, subs]) => subs.includes(subcategory))
      .map(([k]) => k),
  ];
  for (const key of required) {
    if (cat.attributes.includes(key) && applies(cat, key, subcategory, listingType) && (out[key] === undefined || out[key] === '')) {
      details.push({ field: field(`attributes.${key}`), message: 'Required for this category' });
    }
  }
  const minAge = cat.minAgeMonths?.[subcategory];
  if (minAge !== undefined && out.ageMonths !== undefined && out.ageMonths < minAge) {
    details.push({ field: field('attributes.ageMonths'), message: `Puppies and kittens can be given away only from ${minAge} months (8 weeks) old` });
  }
  if (details.length) throw AppError.validation('Check the details for this category.', details);
  return out;
}

const PROHIBITED_RX = new RegExp(`(^|[^\\p{L}\\p{N}])(${PROHIBITED_TERMS.map(escapeRegex).join('|')})s?(?=$|[^\\p{L}\\p{N}])`, 'iu');

/** Safety: items ManaVignan does not allow (protected wildlife, weapons, drugs, counterfeits). */
function assertAllowed(texts) {
  const hit = PROHIBITED_RX.exec(texts.filter(Boolean).join(' \n '));
  if (hit) {
    throw AppError.validation(
      `"${hit[2]}" can't be listed on ManaVignan (protected wildlife, weapons, drugs, prescription medicines and counterfeit goods are not allowed).`,
      [{ field: field('title'), message: 'Prohibited item' }],
    );
  }
}

/**
 * Apply and check input on a listing document. All category rules live here:
 * the subcategory must belong to the category, the listing type must be allowed
 * (and fixed ones are applied), the price unit must fit the type, condition only
 * where it makes sense, details per category, declarations, photos and safety.
 */
function applyInput(doc, input) {
  const set = (k) => input[k] !== undefined;
  for (const k of ['title', 'description', 'category', 'subcategory', 'listingType', 'negotiable', 'declaration']) {
    if (set(k)) doc[k] = input[k];
  }
  if (set('price')) doc.price = input.price ?? undefined;
  if (set('condition')) doc.condition = input.condition ?? undefined;
  if (set('location')) {
    doc.location = {
      area: input.location.area,
      city: input.location.city || DEFAULT_CITY,
      state: 'Andhra Pradesh',
      pincode: input.location.pincode || undefined,
      line: input.location.line || undefined,
    };
  }
  if (set('contact')) doc.contact = { phone: input.contact.phone, whatsapp: input.contact.whatsapp || undefined, name: input.contact.name || undefined };
  if (set('images')) doc.images = assertOwnImages(input.images, 'listing_photo', { max: MAX_PHOTOS, field: 'body.images' });

  const cat = CATEGORY_BY_KEY.get(doc.category);
  if (!cat) throw invalid('category', 'Choose a category');
  const subcat = cat.subcategories.find((s) => s.key === doc.subcategory);
  if (!subcat) throw invalid('subcategory', 'Choose a subcategory of this category');
  // Older categories stay valid for ads that already use them, but new or re-categorised ads use the current ones.
  if ((cat.legacy || subcat.legacy) && (doc.isNew || doc.isModified('category') || doc.isModified('subcategory'))) {
    throw invalid(cat.legacy ? 'category' : 'subcategory', 'This category is no longer offered. Choose another.');
  }
  if (subcat.listingType) doc.listingType = subcat.listingType;
  // The street / landmark and the owner's name are for hostels and rentals only (not someone selling a phone from home).
  if (!cat.separate) {
    if (doc.location?.line) doc.location.line = undefined;
    if (doc.contact?.name) doc.contact.name = undefined;
  }
  if (!cat.listingTypes.includes(doc.listingType) || !LISTING_TYPES.includes(doc.listingType)) {
    throw invalid('listingType', `This category allows: ${cat.listingTypes.join(', ')}`);
  }
  // Rentals take bikes (motorcycles, scooters) and cars only, so every rental shows on the Bikes or Cars screen.
  if (doc.category === 'vehicles' && doc.listingType === 'rent' && !RENTAL_VEHICLE_SUBCATEGORIES.includes(doc.subcategory)
    && (doc.isNew || doc.isModified('subcategory') || doc.isModified('listingType') || doc.isModified('category'))) {
    throw invalid('subcategory', 'Rentals take bikes, scooters and cars only');
  }

  const units = cat.priceUnits?.[doc.listingType] ?? PRICE_UNITS[doc.listingType];
  if (set('priceUnit') || !units.includes(doc.priceUnit)) doc.priceUnit = units.includes(input.priceUnit) ? input.priceUnit : units[0];
  if ((cat.key === 'properties' || cat.key === 'rooms') && doc.listingType === 'rent') doc.priceUnit = 'month'; // rent of a room or home is monthly
  if (doc.listingType !== 'service' && (doc.price === undefined || doc.price === null)) throw invalid('price', 'Enter a price');

  const usesCondition = cat.condition && !(cat.noConditionFor ?? []).includes(doc.subcategory);
  if (!usesCondition) doc.condition = undefined;
  else if (!doc.condition) throw invalid('condition', 'Choose the condition');

  if (set('attributes') || set('category') || set('subcategory') || set('listingType')) {
    doc.attributes = cleanAttributes(cat, doc.subcategory, doc.listingType, set('attributes') ? input.attributes : doc.attributes);
    doc.markModified('attributes');
  }

  const needsDeclaration = cat.declaration && (!cat.declarationFor || cat.declarationFor.includes(doc.subcategory));
  if (needsDeclaration && doc.declaration !== true) throw invalid('declaration', 'Please confirm the statement before posting');
  if (!needsDeclaration) doc.declaration = false;

  assertAllowed([doc.title, doc.description, ...Object.values(doc.attributes ?? {}).filter((v) => typeof v === 'string')]);
}

/* ----------------------------- shapes ----------------------------- */

/** "expired" is derived: an active listing past its end date. */
export function displayStatus(l, now = new Date()) {
  return l.status === S.ACTIVE && l.expiresAt && l.expiresAt <= now ? 'expired' : l.status;
}

function toCard(l, now = new Date()) {
  const shownUnder = displayCategory(l.category, l.subcategory);
  return {
    id: String(l._id),
    title: l.title,
    price: l.price ?? null,
    priceUnit: l.priceUnit,
    negotiable: Boolean(l.negotiable),
    listingType: l.listingType,
    category: l.category,
    subcategory: l.subcategory,
    displayCategory: shownUnder, // older ads: the category they are listed under now
    condition: l.condition ?? null,
    image: l.images?.[0] ?? null,
    location: { area: l.location?.area, city: l.location?.city ?? DEFAULT_CITY },
    featured: Boolean(l.featured),
    status: displayStatus(l, now),
    postedAt: l.publishedAt ?? l.createdAt,
    // Hostels and rents cards show fee details, facilities and availability.
    ...(SEPARATE_KEYS.includes(shownUnder) ? { attributes: l.attributes ?? {}, hasWhatsapp: Boolean(l.contact?.whatsapp) } : {}),
  };
}

/** Ads outside the categories that have their own screen (Hostels, Rents). */
const outsideSeparate = () => ({ $nor: SEPARATE_KEYS.map(categoryFilter) });
/** Hostel and rental ads (their own screens and the Home row). */
const inSeparate = () => ({ $or: SEPARATE_KEYS.map(categoryFilter) });
/** A hostel or rental marked Full leaves every list (it still opens from a link; the owner sees it in My ads). */
const notFull = { 'attributes.availability': { $ne: 'full' } };

/** Hostel and rental cards also show who posted them (the owner's name from their account). */
async function withOwners(docs, cards) {
  const ids = [...new Set(docs.filter((l) => SEPARATE_KEYS.includes(displayCategory(l.category, l.subcategory))).map((l) => String(l.sellerId)))];
  if (!ids.length) return cards;
  const owners = await usersService.getSummariesByIds(ids);
  return cards.map((c, i) => {
    if (c.attributes === undefined) return c; // not a hostel or rental
    const name = docs[i].contact?.name || owners.get(String(docs[i].sellerId))?.name;
    return { ...c, owner: name ? { name } : null };
  });
}

/** "Either" values that also satisfy a filter (an AC filter matches "AC and non-AC rooms"). */
const withBoth = (v) => ({ $in: [v, 'both'] });

function toDetail(l, { viewer, seller, now = new Date() }) {
  const mine = isOwner(viewer, l);
  return {
    ...toCard(l, now),
    description: l.description,
    images: l.images ?? [],
    attributes: l.attributes ?? {},
    location: { area: l.location?.area, city: l.location?.city ?? DEFAULT_CITY, pincode: l.location?.pincode ?? null, line: l.location?.line ?? null },
    // Hostels and rentals: the owner's name the poster gave (else the account name, from `seller`).
    ownerName: l.contact?.name ?? null,
    seller: seller ?? null,
    hasWhatsapp: Boolean(l.contact?.whatsapp),
    isMine: mine,
    // Seller and admin only.
    ...(mine || isAdmin(viewer)
      ? {
          contact: l.contact,
          declaration: Boolean(l.declaration),
          rejectionReason: l.status === S.REJECTED ? (l.rejectionReason ?? null) : null,
          reviewNote: l.status === S.CHANGES_REQUESTED ? (l.reviewNote ?? null) : null,
          submissionStatus: submissionStatus(l, now),
          submittedAt: l.submittedAt ?? null,
          expiresAt: l.expiresAt ?? null,
          stats: { views: l.viewsCount ?? 0, favourites: l.favouritesCount ?? 0, contacts: l.contactCount ?? 0 },
        }
      : {}),
  };
}

/** Public = approved and not expired. */
const publicFilter = (now) => ({ status: S.ACTIVE, expiresAt: { $gt: now } });

/**
 * Rentals (Bikes and Cars) are their own feature: bike and car ads FOR RENT are shown only on the
 * Rentals screens, never in Marketplace lists (Marketplace = things for sale, including used bikes
 * and cars). They stay ordinary listings (same collection, ids, review and owner tools).
 */
export const RENTAL_VEHICLE_SUBCATEGORIES = Object.freeze(['motorcycles', 'scooters', 'cars']);
const RENTAL_VEHICLES = { category: 'vehicles', listingType: 'rent', subcategory: { $in: RENTAL_VEHICLE_SUBCATEGORIES } };
const outsideRentals = () => ({ $nor: [RENTAL_VEHICLES] });
/** The Rentals screens' own query (category Bikes & Cars, For rent). */
const isRentalsQuery = (query) => query.category === 'vehicles' && query.listingType === 'rent';
/** A shared link still opens for sold or rented items (labelled), but they leave every list. */
const isPubliclyVisible = (l, now) => (l.status === S.ACTIVE && l.expiresAt > now) || l.status === S.SOLD || l.status === S.RENTED;

/* ----------------------------- public ----------------------------- */

/** [category, subcategory] pairs whose names match every query word; `current`: only those offered today. */
function matchingPairs(tokens, { current = false } = {}) {
  if (!tokens.length) return [];
  const rxs = tokens.map((t) => new RegExp(`(^|\\s)${escapeRegex(t)}`, 'i'));
  const out = [];
  for (const c of MARKET_CATEGORIES) {
    if (current && c.legacy) continue;
    for (const s of c.subcategories) {
      if (current && s.legacy) continue;
      const text = `${s.name.en} ${s.name.te ?? ''} ${c.name.en}`;
      if (rxs.every((rx) => rx.test(text))) out.push([c, s]);
    }
  }
  return out;
}

/** Subcategory keys whose names match every query word (for search; older ones included so their ads are found). */
const matchingSubcategories = (tokens) => [...new Set(matchingPairs(tokens).map(([, s]) => s.key))];

/** Conditions counted as "Used" in the filter (New and Like new are their own choices). */
const USED_CONDITIONS = ['good', 'fair', 'for_parts'];

const CARD_SELECT = 'title price priceUnit negotiable listingType category subcategory condition images location featured status expiresAt publishedAt createdAt attributes contact.whatsapp contact.name sellerId';

const SORTS = {
  newest: { featured: -1, publishedAt: -1, _id: -1 },
  price_asc: { price: 1, publishedAt: -1, _id: -1 },
  price_desc: { price: -1, publishedAt: -1, _id: -1 },
};

/** Browse and search: active listings only, server-side filters, sorting and pagination. */
export async function listPublic(query, now = new Date()) {
  const { page, limit, skip } = getPagination(query);
  const and = [publicFilter(now)];
  if (query.category) {
    and.push(categoryFilter(query.category));
    if (SEPARATE_KEYS.includes(query.category) && !query.seller) and.push(notFull);
  }
  // Hostels and rents have their own screens; the general marketplace does not list them.
  else if (!query.seller) and.push(outsideSeparate());
  // Marketplace lists leave bike and car rentals to the Rentals screens (a seller's own list keeps them).
  if (!query.seller && !isRentalsQuery(query)) and.push(outsideRentals());
  if (query.subcategory) and.push({ subcategory: query.subcategory });
  if (query.listingType) and.push({ listingType: query.listingType });
  if (query.condition) and.push({ condition: query.condition === 'used' ? { $in: USED_CONDITIONS } : query.condition });
  if (query.negotiable !== undefined) and.push(query.negotiable ? { negotiable: true } : { negotiable: { $ne: true } });
  if (query.seller) and.push({ sellerId: new mongoose.Types.ObjectId(query.seller) });
  if (query.area) and.push({ 'location.area': new RegExp(`^${escapeRegex(query.area)}$`, 'i') });
  if (query.featured !== undefined) and.push({ featured: query.featured });
  if (query.minPrice !== undefined || query.maxPrice !== undefined) {
    and.push({ price: { ...(query.minPrice !== undefined ? { $gte: query.minPrice } : {}), ...(query.maxPrice !== undefined ? { $lte: query.maxPrice } : {}) } });
  }
  if (query.bedrooms !== undefined) and.push({ 'attributes.bedrooms': { $gte: query.bedrooms } });
  if (query.furnishing) and.push({ 'attributes.furnishing': query.furnishing });
  if (query.fuel) and.push({ 'attributes.fuel': query.fuel });
  if (query.minYear) and.push({ 'attributes.year': { $gte: query.minYear } });
  if (query.brand) and.push({ 'attributes.brand': new RegExp(`^${escapeRegex(query.brand)}`, 'i') });
  if (query.breed) and.push({ 'attributes.breed': new RegExp(escapeRegex(query.breed), 'i') });
  // Hostels and rents
  if (query.bhk !== undefined) and.push({ 'attributes.bedrooms': query.bhk >= 3 ? { $gte: 3 } : query.bhk });
  if (query.hostelFor) and.push({ 'attributes.hostelFor': query.hostelFor });
  if (query.sharing) and.push({ 'attributes.sharing': withBoth(query.sharing) });
  if (query.ac) and.push({ 'attributes.ac': withBoth(query.ac) });
  if (query.food) and.push({ 'attributes.food': { $in: ['included', 'optional'] } });
  if (query.facilities?.length) and.push({ 'attributes.facilities': { $all: query.facilities } });
  if (query.available) and.push({ 'attributes.availability': { $in: ['available', 'few_left'] } });
  if (query.postedBy) and.push({ 'attributes.postedBy': query.postedBy });
  const tokens = tokenize(query.q);
  if (tokens.length) {
    const subs = matchingSubcategories(tokens);
    and.push(matchFilter(tokens, ['title', 'description', 'attributes.brand', 'attributes.model', 'attributes.breed'], { alsoMatch: subs.length ? [{ subcategory: { $in: subs } }] : [] }));
  }
  const filter = { $and: and };
  const [items, total] = await Promise.all([
    Listing.find(filter)
      .select(CARD_SELECT)
      .slice('images', 1)
      .sort(SORTS[query.sort] ?? SORTS.newest)
      .skip(skip)
      .limit(limit)
      .lean(),
    Listing.countDocuments(filter),
  ]);
  return { items: await withOwners(items, items.map((l) => toCard(l, now))), meta: buildMeta({ page, limit, total }) };
}

/** Home's "Hostels & Rentals" row: the newest live hostel and rental ads that still have room. */
export async function housingHome(now = new Date()) {
  const items = await Listing.find({ $and: [publicFilter(now), inSeparate(), notFull] })
    .select(CARD_SELECT)
    .slice('images', 1)
    .sort({ featured: -1, publishedAt: -1, _id: -1 })
    .limit(10)
    .lean();
  return { items: await withOwners(items, items.map((l) => toCard(l, now))) };
}

/** How many ads Home's "Recently Listed" row shows. */
export const RECENT_HOME_LIMIT = 10;

/**
 * Home's "Recently Listed" row: the newest live ads (approved, not expired; never pending, rejected,
 * hidden, closed or deleted), newest first with no featured boost. Hostels and rents are left out:
 * they have their own Home row. Only what a small card needs.
 */
export async function recentHome(now = new Date()) {
  const items = await Listing.find({ $and: [publicFilter(now), outsideSeparate(), outsideRentals()] })
    .select('title price priceUnit listingType condition images location publishedAt createdAt')
    .slice('images', 1)
    .sort({ publishedAt: -1, _id: -1 })
    .limit(RECENT_HOME_LIMIT)
    .lean();
  return {
    items: items.map((l) => ({
      id: String(l._id),
      title: l.title,
      price: l.price ?? null,
      priceUnit: l.priceUnit,
      listingType: l.listingType,
      condition: l.condition ?? null,
      image: l.images?.[0]?.url ? { url: l.images[0].url } : null,
      area: l.location?.area ?? null,
      postedAt: l.publishedAt ?? l.createdAt,
    })),
  };
}

/**
 * Marketplace home:
 *   featured     ads an admin featured
 *   recommended  from the categories the person looked at on this device (sent by the app), else
 *                the ads people save and open most; never a guess about the person
 *   recent       newest first ("Fresh recommendations")
 *   nearby       in the person's area, else on and around the Vignan campus (CAMPUS_AREAS)
 */
export async function home({ area, categories = [] } = {}, now = new Date()) {
  const base = { $and: [publicFilter(now), outsideSeparate(), outsideRentals()] }; // hostels, rents and vehicle rentals have their own screens
  const find = (extra, sort, limit) => Listing.find({ $and: [base, extra] }).select(CARD_SELECT).slice('images', 1).sort(sort).limit(limit).lean();
  const wanted = categories.filter((k) => CATEGORY_BY_KEY.has(k)).slice(0, 5);
  const near = area ? [new RegExp(`^${escapeRegex(area)}$`, 'i')] : CAMPUS_AREAS.map((a) => new RegExp(`^${escapeRegex(a)}$`, 'i'));
  const [featured, recommended, recent, nearby] = await Promise.all([
    find({ featured: true }, { publishedAt: -1 }, 8),
    find(wanted.length ? { $or: wanted.map(categoryFilter) } : {}, { favouritesCount: -1, viewsCount: -1, publishedAt: -1, _id: -1 }, 8),
    find({}, { publishedAt: -1, _id: -1 }, 12),
    find({ 'location.area': { $in: near } }, { publishedAt: -1, _id: -1 }, 8),
  ]);
  return {
    featured: featured.map((l) => toCard(l, now)),
    recommended: recommended.map((l) => toCard(l, now)),
    recommendedFrom: wanted.length ? 'viewed' : 'popular',
    recent: recent.map((l) => toCard(l, now)),
    nearby: nearby.map((l) => toCard(l, now)),
    area: area ?? null,
  };
}

/**
 * Global search (GET /search, type "listing"): live ads whose title, description,
 * brand, model or breed match every word, or whose subcategory name matches.
 * `area` keeps ads in that area. Ranked like the other search types.
 */
export async function searchPublic({ tokens, fuzzy = false, query = '', area, page = 1, limit = 20 }, now = new Date()) {
  const subs = fuzzy ? [] : matchingSubcategories(tokens);
  const and = [publicFilter(now), matchFilter(tokens, ['title', 'description', 'attributes.brand', 'attributes.model', 'attributes.breed'], { fuzzy, alsoMatch: subs.length ? [{ subcategory: { $in: subs } }] : [] })];
  if (area) and.push({ 'location.area': new RegExp(`^${escapeRegex(area)}$`, 'i') });
  const candidates = await Listing.find({ $and: and }).select(`${CARD_SELECT} description`).slice('images', 1).sort({ publishedAt: -1, _id: -1 }).limit(CANDIDATE_LIMIT).lean();
  const rows = candidates.map((l, order) => ({
    l,
    order,
    score: relevance(tokens, { primary: l.title, secondary: [l.description], categoryMatch: subs.includes(l.subcategory) }, { fuzzy, query }),
  }));
  const ranked = rankPage(rows, { page, limit });
  return { items: ranked.page.map((r) => toCard(r.l, now)), total: ranked.total, capped: ranked.capped };
}

/** Search suggestions: titles of live listings and matching subcategories. */
export async function suggest(q, now = new Date()) {
  const tokens = tokenize(q);
  if (!tokens.length) return { titles: [], subcategories: [] };
  const rows = await Listing.find({ $and: [publicFilter(now), outsideRentals(), matchFilter(tokens, ['title'])] })
    .select('title')
    .sort({ publishedAt: -1 })
    .limit(6)
    .lean();
  const subcategories = matchingPairs(tokens, { current: true })
    .slice(0, 4)
    .map(([c, sub]) => ({ category: c.key, subcategory: sub.key, name: sub.name }));
  return { titles: [...new Set(rows.map((r) => r.title))], subcategories };
}

/**
 * Detail. Live listings are public; sold/rented ones still open from a link
 * (labelled). The seller and admins see their own in any state except removed.
 * Everyone else: 404 (no probing of pending or rejected listings).
 */
export async function getListing(id, viewer, now = new Date()) {
  const l = await Listing.findById(id).lean();
  if (!l || l.status === S.REMOVED) throw AppError.notFound('Listing not found.');
  if (!isPubliclyVisible(l, now) && !isOwner(viewer, l) && !isAdmin(viewer)) throw AppError.notFound('Listing not found.');
  const sellers = await usersService.getSummariesByIds([l.sellerId], { memberSince: true });
  return toDetail(l, { viewer, seller: sellers.get(String(l.sellerId)) ?? null, now });
}

/** Count a view of a live listing (not the seller's own). Fire and forget. */
export function recordView(id, viewer, now = new Date()) {
  return Listing.updateOne({ _id: id, ...publicFilter(now), ...(viewer ? { sellerId: { $ne: viewer.id } } : {}) }, { $inc: { viewsCount: 1 } })
    .exec()
    .catch(() => {});
}

/** The seller's phone and WhatsApp, for signed-in people only (rate limited at the route). */
export async function revealContact(user, id, now = new Date()) {
  const l = await Listing.findById(id).select('contact status expiresAt sellerId').lean();
  if (!l || l.status === S.REMOVED) throw AppError.notFound('Listing not found.');
  const mine = isOwner(user, l);
  if (!mine && !isAdmin(user) && !(l.status === S.ACTIVE && l.expiresAt > now)) throw AppError.notFound('Listing not found.');
  if (!mine) await Listing.updateOne({ _id: l._id }, { $inc: { contactCount: 1 } });
  return { phone: l.contact.phone, whatsapp: l.contact.whatsapp ?? null };
}

/* ----------------------------- sellers ----------------------------- */

async function loadOwn(user, id) {
  const l = await Listing.findById(id);
  if (!l || l.status === S.REMOVED || !isOwner(user, l)) throw AppError.notFound('Listing not found.');
  return l;
}

async function assertCanPost(user, now) {
  const since = new Date(now.getTime() - DAY_MS);
  const [today, open] = await Promise.all([
    Listing.countDocuments({ sellerId: user.id, createdAt: { $gte: since } }),
    Listing.countDocuments({ sellerId: user.id, status: { $in: [S.DRAFT, S.PENDING, S.CHANGES_REQUESTED, S.ACTIVE] } }),
  ]);
  if (today >= LISTING_LIMITS.perDay) {
    throw new AppError('RATE_LIMITED', `You can post up to ${LISTING_LIMITS.perDay} ads a day. Please try again tomorrow.`);
  }
  if (open >= LISTING_LIMITS.open) {
    throw AppError.conflict(`You already have ${LISTING_LIMITS.open} open ads. Close or delete some before posting more.`);
  }
}

/** The same seller posting the same title twice while the first is still open is a duplicate. */
async function assertNotDuplicate(user, title, exceptId) {
  const dup = await Listing.exists({
    sellerId: user.id,
    title: new RegExp(`^${escapeRegex(title.trim())}$`, 'i'),
    status: { $in: [S.PENDING, S.ACTIVE] },
    ...(exceptId ? { _id: { $ne: exceptId } } : {}),
  });
  if (dup) throw AppError.conflict('You already have an open ad with this title.', [{ field: 'body.title', message: 'Duplicate ad' }]);
}

/** Post an ad. `submit: true` sends it for review (pending); otherwise it is saved as a draft. */
export async function create(user, input, now = new Date()) {
  await assertCanPost(user, now);
  const doc = new Listing({ sellerId: user.id, priceUnit: 'total' });
  applyInput(doc, input);
  if (input.submit) {
    await assertNotDuplicate(user, doc.title);
    doc.status = S.PENDING;
    doc.submittedAt = now;
  } else doc.status = S.DRAFT;
  doc.isSeed = false;
  await doc.save();
  if (doc.status === S.PENDING) await notifySeller(doc, 'submission_received');
  return toDetail(doc.toObject(), { viewer: user, seller: null, now });
}

/**
 * Edit own ad. A live (or expired) ad that is edited goes back to review, so
 * nothing reaches the public unchecked. Suspended ads can't be edited; sold and
 * rented ones are closed.
 */
export async function update(user, id, input, now = new Date()) {
  const doc = await loadOwn(user, id);
  if (doc.status === S.SUSPENDED) throw AppError.conflict('This ad was taken down by the ManaVignan team and can no longer be edited.');
  if (doc.status === S.SOLD || doc.status === S.RENTED) throw AppError.conflict('This ad is closed.');
  const readStatus = doc.status;
  applyInput(doc, input);
  const wasLive = doc.status === S.ACTIVE;
  if (wasLive || input.submit || doc.status === S.PENDING) {
    await assertNotDuplicate(user, doc.title, doc._id);
    if (doc.status !== S.PENDING) {
      doc.status = S.PENDING;
      doc.submittedAt = now;
    }
    doc.rejectionReason = undefined;
    doc.reviewNote = undefined;
    doc.featured = false;
  }
  await saveIfStatusUnchanged(doc, readStatus);
  if (readStatus !== S.PENDING && doc.status === S.PENDING) await notifySeller(doc, 'submission_received');
  return toDetail(doc.toObject(), { viewer: user, seller: null, now });
}

/** Seller actions: mark sold / rented, renew, or send a draft or rejected ad for review. */
export async function setStatus(user, id, { status }, now = new Date()) {
  const doc = await loadOwn(user, id);
  const readStatus = doc.status;
  const shown = displayStatus(doc, now);
  if (status === 'sold' || status === 'rented') {
    if (shown !== 'active' && shown !== 'expired') throw AppError.conflict('Only a live ad can be closed.');
    if (status === 'rented' && doc.listingType !== 'rent') throw invalid('status', 'Only rental ads can be marked rented');
    if (status === 'sold' && doc.listingType === 'rent') throw invalid('status', 'Mark a rental ad as rented');
    doc.status = status === 'sold' ? S.SOLD : S.RENTED;
    doc.closedAt = now;
    doc.featured = false;
  } else if (status === 'renew') {
    const endsSoon = doc.status === S.ACTIVE && doc.expiresAt && doc.expiresAt.getTime() - now.getTime() <= RENEW_WINDOW_DAYS * DAY_MS;
    if (!endsSoon) throw AppError.conflict(`An ad can be renewed in its last ${RENEW_WINDOW_DAYS} days or after it has expired.`);
    doc.expiresAt = new Date(now.getTime() + LISTING_DAYS * DAY_MS);
  } else if (status === 'submit') {
    if (![S.DRAFT, S.REJECTED, S.CHANGES_REQUESTED].includes(doc.status)) throw AppError.conflict('Only a draft, a rejected ad or one with requested changes can be sent for review.');
    await assertNotDuplicate(user, doc.title, doc._id);
    doc.status = S.PENDING;
    doc.submittedAt = now;
    doc.rejectionReason = undefined;
    doc.reviewNote = undefined;
  }
  await saveIfStatusUnchanged(doc, readStatus);
  if (readStatus !== S.PENDING && doc.status === S.PENDING) await notifySeller(doc, 'submission_received');
  return toDetail(doc.toObject(), { viewer: user, seller: null, now });
}

/** Delete own ad: it disappears everywhere (kept as "removed" for the record). */
export async function remove(user, id) {
  const doc = await loadOwn(user, id);
  doc.status = S.REMOVED;
  doc.featured = false;
  await doc.save();
  return { id: String(doc._id), removed: true };
}

/** My Marketplace: every ad of mine except removed ones, newest first (grouped by status in the app). */
export async function listMine(user, now = new Date()) {
  const items = await Listing.find({ sellerId: user.id, status: { $ne: S.REMOVED } })
    .sort({ updatedAt: -1, _id: -1 })
    .limit(200)
    .lean();
  return items.map((l) => ({
    ...toCard(l, now),
    rejectionReason: l.status === S.REJECTED ? (l.rejectionReason ?? null) : null,
    reviewNote: l.status === S.CHANGES_REQUESTED ? (l.reviewNote ?? null) : null,
    expiresAt: l.expiresAt ?? null,
    suspended: l.status === S.SUSPENDED,
    stats: { views: l.viewsCount ?? 0, favourites: l.favouritesCount ?? 0, contacts: l.contactCount ?? 0 },
  }));
}

/* ----------------------------- favourites (favorites module) ----------------------------- */

/** Live listings by id as cards (Saved page); others are left out (shown as "no longer available"). */
export async function getPublicByIds(ids, now = new Date()) {
  if (!ids.length) return new Map();
  const items = await Listing.find({ _id: { $in: ids }, ...publicFilter(now) }).select(CARD_SELECT).slice('images', 1).lean();
  return new Map(items.map((l) => [String(l._id), toCard(l, now)]));
}

/** Keep the favourites count in step with saves (called by the favorites module). */
export async function adjustFavourites(id, delta) {
  await Listing.updateOne({ _id: id, ...(delta < 0 ? { favouritesCount: { $gt: 0 } } : {}) }, { $inc: { favouritesCount: delta } });
}

/* ----------------------------- admin ----------------------------- */

const ADMIN_STATUS = {
  pending: { status: S.PENDING },
  rejected: { status: S.REJECTED },
  changes_requested: { status: S.CHANGES_REQUESTED },
  suspended: { status: S.SUSPENDED },
  sold: { status: S.SOLD },
  rented: { status: S.RENTED },
  draft: { status: S.DRAFT },
};

/** Review queue and management lists. Pending: oldest first; others newest first. */
export async function adminList({ status = 'pending', q, featured, category, listingType, page, limit }, now = new Date()) {
  const p = getPagination({ page, limit });
  const and = [];
  if (status === 'active') and.push(publicFilter(now));
  else if (status === 'expired') and.push({ status: S.ACTIVE, expiresAt: { $lte: now } });
  else and.push(ADMIN_STATUS[status]);
  if (featured !== undefined) and.push({ featured });
  if (q) and.push({ title: new RegExp(escapeRegex(q), 'i') });
  if (category?.length) and.push({ category: { $in: category } });
  if (listingType) and.push({ listingType });
  const filter = { $and: and };
  const [items, total] = await Promise.all([
    Listing.find(filter)
      .sort(status === 'pending' ? { submittedAt: 1, _id: 1 } : { updatedAt: -1, _id: -1 })
      .skip(p.skip)
      .limit(p.limit)
      .lean(),
    Listing.countDocuments(filter),
  ]);
  const sellers = await usersService.getAdminContactsByIds([...new Set(items.map((l) => String(l.sellerId)))]);
  return {
    items: items.map((l) => ({
      ...toCard(l, now),
      description: l.description,
      images: l.images ?? [],
      attributes: l.attributes ?? {},
      declaration: Boolean(l.declaration),
      contact: l.contact,
      seller: sellers.get(String(l.sellerId)) ?? null,
      submittedAt: l.submittedAt ?? null,
      rejectionReason: l.rejectionReason ?? null,
      reviewNote: l.status === S.CHANGES_REQUESTED ? (l.reviewNote ?? null) : null,
      submissionCategory: submissionCategory(l), // product, bike-rental, car-rental, house, hostel
      moderationReason: l.moderation?.reason ?? null,
      stats: { views: l.viewsCount ?? 0, favourites: l.favouritesCount ?? 0, contacts: l.contactCount ?? 0 },
    })),
    meta: buildMeta({ page: p.page, limit: p.limit, total }),
  };
}

/** Counts for the admin tabs. */
export async function adminCounts(now = new Date()) {
  const [pending, active, suspended, rejected, changesRequested] = await Promise.all([
    Listing.countDocuments({ status: S.PENDING }),
    Listing.countDocuments(publicFilter(now)),
    Listing.countDocuments({ status: S.SUSPENDED }),
    Listing.countDocuments({ status: S.REJECTED }),
    Listing.countDocuments({ status: S.CHANGES_REQUESTED }),
  ]);
  return { pending, active, suspended, rejected, changesRequested };
}

async function loadAny(id) {
  const doc = await Listing.findById(id);
  if (!doc || doc.status === S.REMOVED) throw AppError.notFound('Listing not found.');
  return doc;
}

/** Approve a pending ad: it goes live for LISTING_DAYS days. */
export async function approve(admin, id, now = new Date()) {
  const doc = await loadAny(id);
  if (doc.status !== S.PENDING) throw AppError.conflict('Only a pending ad can be approved.');
  doc.status = S.ACTIVE;
  doc.publishedAt = doc.publishedAt ?? now;
  doc.expiresAt = new Date(now.getTime() + LISTING_DAYS * DAY_MS);
  doc.reviewedBy = admin.id;
  doc.reviewedAt = now;
  doc.rejectionReason = undefined;
  doc.reviewNote = undefined;
  await saveIfStatusUnchanged(doc, S.PENDING);
  await auditService.record({ admin, contentType: 'listing', contentId: doc._id, action: 'approve', title: doc.title });
  // Approval publishes the ad at once, so this one notification means "approved and live".
  await notifySeller(doc, 'submission_approved');
  return { id: String(doc._id), status: doc.status, expiresAt: doc.expiresAt };
}

/**
 * Admin edit of any ad (wording, price, photos, contact, category). Unlike a seller's
 * edit it does not send the ad back to review: it keeps its status. Removed ads can't
 * be edited. Logged in the moderation history.
 */
export async function adminUpdate(admin, id, input, now = new Date()) {
  const doc = await loadAny(id);
  if (doc.status === S.REMOVED) throw AppError.notFound('Listing not found.');
  applyInput(doc, input);
  await doc.save();
  await auditService.record({ admin, contentType: 'listing', contentId: doc._id, action: 'edit', title: doc.title });
  return toDetail(doc.toObject(), { viewer: admin, seller: null, now });
}

/** Reject a pending ad with a reason the seller can read (they may edit and send it again). */
export async function reject(admin, id, reason, now = new Date()) {
  const doc = await loadAny(id);
  if (doc.status !== S.PENDING) throw AppError.conflict('Only a pending ad can be rejected.');
  doc.status = S.REJECTED;
  doc.rejectionReason = reason;
  doc.reviewedBy = admin.id;
  doc.reviewedAt = now;
  doc.reviewNote = undefined;
  await saveIfStatusUnchanged(doc, S.PENDING);
  await auditService.record({ admin, contentType: 'listing', contentId: doc._id, action: 'reject', reason, title: doc.title });
  await notifySeller(doc, 'submission_rejected');
  return { id: String(doc._id), status: doc.status };
}

/** Ask the seller to change a pending ad (a note they can read); they edit and send it again. */
export async function requestChanges(admin, id, note, now = new Date()) {
  const doc = await loadAny(id);
  if (doc.status !== S.PENDING) throw AppError.conflict('Changes can be requested only for a pending ad.');
  doc.status = S.CHANGES_REQUESTED;
  doc.reviewNote = note;
  doc.rejectionReason = undefined;
  doc.reviewedBy = admin.id;
  doc.reviewedAt = now;
  await saveIfStatusUnchanged(doc, S.PENDING);
  await auditService.record({ admin, contentType: 'listing', contentId: doc._id, action: 'request_changes', reason: note, title: doc.title });
  await notifySeller(doc, 'submission_changes_requested');
  return { id: String(doc._id), status: doc.status };
}

/** Feature (or stop featuring) a live ad on the Marketplace home. */
export async function setFeatured(admin, id, featured, now = new Date()) {
  const doc = await loadAny(id);
  if (featured && displayStatus(doc, now) !== S.ACTIVE) throw AppError.conflict('Only a live ad can be featured.');
  doc.featured = featured;
  await doc.save();
  await auditService.record({ admin, contentType: 'listing', contentId: doc._id, action: featured ? 'feature' : 'unfeature', title: doc.title });
  return { id: String(doc._id), featured: doc.featured };
}

/* ----------------------------- moderation (shared admin tools) ----------------------------- */

const MOD = {
  hiddenStatus: S.SUSPENDED,
  publicStatuses: [S.ACTIVE],
  titleField: 'title',
  authorFields: ['sellerId'],
  select: 'title status sellerId moderation category subcategory createdAt updatedAt',
};

/** Reports: title, status, whether it is public, and the seller (who can be blocked). */
export async function moderationInfo(ids, now = new Date()) {
  if (!ids.length) return new Map();
  const items = await Listing.find({ _id: { $in: ids } }).select('title status sellerId expiresAt').lean();
  return new Map(
    items.map((l) => [String(l._id), { title: l.title, status: l.status, isPublic: l.status === S.ACTIVE && l.expiresAt > now, responsibleUserId: String(l.sellerId) }]),
  );
}

export async function moderationRows(query) {
  const { items, total } = await listForModeration(Listing, MOD, query);
  return { items: items.map((l) => ({ ...moderationRow(l, MOD), title: l.title, category: l.category, subcategory: l.subcategory })), total };
}

/** Suspend (= the moderation "archive"): off the Marketplace, restorable; the seller can't edit it. */
export async function adminArchive(admin, id, reason) {
  const doc = await loadAny(id);
  const readStatus = doc.status;
  markArchived(doc, { admin, reason, hiddenStatus: S.SUSPENDED, fallbackStatus: S.ACTIVE });
  doc.featured = false;
  await saveIfStatusUnchanged(doc, readStatus);
  await notifySeller(doc, 'submission_suspended');
  return { ...moderationRow(doc.toObject(), MOD), title: doc.title };
}

export async function adminRestore(admin, id) {
  const doc = await loadAny(id);
  markRestored(doc, { hiddenStatus: S.SUSPENDED, fallbackStatus: S.ACTIVE, allowedStatuses: [S.ACTIVE, S.PENDING, S.DRAFT, S.REJECTED, S.CHANGES_REQUESTED, S.SOLD, S.RENTED] });
  await saveIfStatusUnchanged(doc, S.SUSPENDED);
  await notifySeller(doc, 'submission_restored');
  return { ...moderationRow(doc.toObject(), MOD), title: doc.title };
}

/** Delete the record permanently. Returns its photos that no other ad uses. */
export async function adminPurge(id) {
  const doc = await Listing.findById(id).select('title images').lean();
  if (!doc) throw AppError.notFound('Listing not found.');
  await Listing.deleteOne({ _id: doc._id });
  await notifications.removeForListing(doc._id);
  return { title: doc.title, images: await unusedImageIds(Listing, 'images.publicId', (doc.images ?? []).map((i) => i.publicId)) };
}

export const isValidId = (id) => mongoose.isValidObjectId(id);
