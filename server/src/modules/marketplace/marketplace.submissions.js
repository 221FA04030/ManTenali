import mongoose from 'mongoose';
import { Listing, LISTING_STATUS as S } from './marketplace.model.js';
import { categoryFilter, displayCategory } from './marketplace.categories.js';
import { AppError } from '../../common/errors/index.js';
import { getPagination, buildMeta } from '../../common/utils/pagination.js';

/**
 * "My Submissions": one view of everything a person posted for review, across the
 * four places that post ads (Marketplace products, Bike & Car Rentals, Rooms /
 * Houses, Hostels). They are all marketplace listings, so this is a read layer
 * over the one `market_listings` collection, not a second store: the stored
 * listing status is the only source of truth and is translated here.
 *
 * User-facing statuses (SUBMISSION_STATUS) and where they come from:
 *   DRAFT              draft          saved, never sent for review
 *   UNDER_REVIEW       pending        received and waiting for (or in) admin review
 *   CHANGES_REQUESTED  changes_requested  the admin asked for changes
 *   REJECTED           rejected       not approved (reason shown)
 *   PUBLISHED          active, before expiresAt   approved and publicly visible
 *                      (approval publishes at once: there is no separate publish step)
 *   EXPIRED            active, past expiresAt     approved, listing period over (renewable)
 *   CLOSED             sold / rented  approved, then closed by the seller
 *   TAKEN_DOWN         suspended      removed from public view by an admin
 * "Submitted" is not a stored state: a submission is under review from the moment
 * it is saved. Deleted ads (removed) are not shown.
 */
export const SUBMISSION_STATUS = Object.freeze({
  DRAFT: 'DRAFT',
  UNDER_REVIEW: 'UNDER_REVIEW',
  CHANGES_REQUESTED: 'CHANGES_REQUESTED',
  REJECTED: 'REJECTED',
  PUBLISHED: 'PUBLISHED',
  EXPIRED: 'EXPIRED',
  CLOSED: 'CLOSED',
  TAKEN_DOWN: 'TAKEN_DOWN',
});
const U = SUBMISSION_STATUS;

/** Stored statuses behind each filter tab. "approved" = everything an admin approved. */
export const SUBMISSION_FILTERS = Object.freeze({
  all: null,
  under_review: [S.PENDING],
  approved: [S.ACTIVE, S.SOLD, S.RENTED],
  rejected: [S.REJECTED],
  changes_requested: [S.CHANGES_REQUESTED],
});

const RENT_VEHICLE = { category: 'vehicles', listingType: 'rent' };
const CATEGORY_QUERIES = {
  hostel: () => categoryFilter('hostels'),
  house: () => ({ $or: [categoryFilter('rooms'), { category: 'properties' }] }),
  'bike-rental': () => ({ ...RENT_VEHICLE, subcategory: { $ne: 'cars' } }),
  'car-rental': () => ({ ...RENT_VEHICLE, subcategory: 'cars' }),
};
/** Mongo filter for one posting place (same split as submissionCategory). */
export function submissionCategoryFilter(key) {
  if (key === 'product') return { $nor: Object.values(CATEGORY_QUERIES).map((f) => f()) };
  return CATEGORY_QUERIES[key]?.() ?? null;
}
export const SUBMISSION_CATEGORIES = Object.freeze(['product', 'bike-rental', 'car-rental', 'house', 'hostel']);

/** Which of the four posting places an ad belongs to. */
export function submissionCategory(l) {
  const shown = displayCategory(l.category, l.subcategory);
  if (shown === 'hostels') return 'hostel';
  if (shown === 'rooms' || shown === 'properties') return 'house';
  if (l.category === 'vehicles' && l.listingType === 'rent') return l.subcategory === 'cars' ? 'car-rental' : 'bike-rental';
  return 'product';
}

/** The user-facing status of a listing (never assumed; always from the stored state). */
export function submissionStatus(l, now = new Date()) {
  switch (l.status) {
    case S.DRAFT:
      return U.DRAFT;
    case S.PENDING:
      return U.UNDER_REVIEW;
    case S.CHANGES_REQUESTED:
      return U.CHANGES_REQUESTED;
    case S.REJECTED:
      return U.REJECTED;
    case S.ACTIVE:
      return l.expiresAt && l.expiresAt <= now ? U.EXPIRED : U.PUBLISHED;
    case S.SOLD:
    case S.RENTED:
      return U.CLOSED;
    case S.SUSPENDED:
      return U.TAKEN_DOWN;
    default:
      return null;
  }
}

/** What the person sees about a submission. Admin identities and internal notes are never included. */
export function toSubmission(l, now = new Date()) {
  const status = submissionStatus(l, now);
  return {
    id: String(l._id),
    title: l.title,
    category: submissionCategory(l),
    marketCategory: l.category,
    subcategory: l.subcategory,
    listingType: l.listingType,
    image: l.images?.[0]?.url ? { url: l.images[0].url } : null,
    submittedAt: l.submittedAt ?? null, // null for a draft never sent
    createdAt: l.createdAt,
    statusChangedAt: l.statusChangedAt ?? l.updatedAt,
    status,
    listingStatus: l.status === S.ACTIVE && status === U.EXPIRED ? 'expired' : l.status,
    approved: Boolean(l.publishedAt) && [S.ACTIVE, S.SOLD, S.RENTED].includes(l.status),
    published: status === U.PUBLISHED,
    reviewedAt: l.reviewedAt ?? null,
    publishedAt: l.publishedAt ?? null,
    expiresAt: l.expiresAt ?? null,
    closedAt: l.closedAt ?? null,
    // The admin's words for the person: the rejection reason, or what to change.
    adminFeedback: l.status === S.REJECTED ? (l.rejectionReason ?? null) : l.status === S.CHANGES_REQUESTED ? (l.reviewNote ?? null) : null,
  };
}

const SELECT = 'title category subcategory listingType images status submittedAt createdAt updatedAt statusChangedAt publishedAt reviewedAt expiresAt closedAt rejectionReason reviewNote';

/**
 * GET /marketplace/submissions - the signed-in person's own submissions (ownership
 * comes from the session, never from the request), newest first, with summary
 * counts over all of them so the numbers never depend on the page or filter.
 */
export async function listSubmissions(user, { filter = 'all', category, page, limit } = {}, now = new Date()) {
  const p = getPagination({ page, limit });
  const statuses = SUBMISSION_FILTERS[filter];
  const and = [{ sellerId: user.id, status: statuses ? { $in: statuses } : { $ne: S.REMOVED } }];
  if (category) and.push(submissionCategoryFilter(category));
  const where = { $and: and };
  const [items, total, byStatus] = await Promise.all([
    Listing.find(where).select(SELECT).slice('images', 1).sort({ createdAt: -1, _id: -1 }).skip(p.skip).limit(p.limit).lean(),
    Listing.countDocuments(where),
    Listing.aggregate([{ $match: { sellerId: new mongoose.Types.ObjectId(String(user.id)), status: { $ne: S.REMOVED } } }, { $group: { _id: '$status', n: { $sum: 1 } } }]),
  ]);
  const count = Object.fromEntries(byStatus.map((r) => [r._id, r.n]));
  const sum = (keys) => keys.reduce((a, k) => a + (count[k] ?? 0), 0);
  const summary = {
    total: byStatus.reduce((a, r) => a + r.n, 0),
    underReview: sum(SUBMISSION_FILTERS.under_review),
    approved: sum(SUBMISSION_FILTERS.approved),
    rejected: sum(SUBMISSION_FILTERS.rejected),
    changesRequested: sum(SUBMISSION_FILTERS.changes_requested),
    drafts: count[S.DRAFT] ?? 0,
    takenDown: count[S.SUSPENDED] ?? 0,
  };
  return { items: items.map((l) => toSubmission(l, now)), meta: { ...buildMeta({ page: p.page, limit: p.limit, total }), summary } };
}

/** One of my submissions. Someone else's, or a deleted one: 404 (no probing of ids). */
export async function getSubmission(user, id, now = new Date()) {
  const l = await Listing.findOne({ _id: id, sellerId: user.id, status: { $ne: S.REMOVED } }).select(SELECT).slice('images', 1).lean();
  if (!l) throw AppError.notFound('Submission not found.');
  return toSubmission(l, now);
}
