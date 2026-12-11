import mongoose from 'mongoose';
import { moderationField } from '../../common/utils/moderation.js';
import { CONDITIONS, LISTING_TYPES } from './marketplace.categories.js';

/**
 * Marketplace listing statuses.
 *   draft      saved, not sent for review (owner only)
 *   pending    waiting for an admin (every new or edited listing)
 *   active     approved and public until `expiresAt`
 *   changes_requested  the admin asked for changes (note the seller can read); edit and send again
 *   rejected   refused with a reason the seller can read; may be edited and sent again
 *   sold       / rented: the seller closed it (still opens from a link, labelled)
 *   suspended  taken down by an admin (moderation record kept; restorable)
 *   removed    deleted by its seller (kept only for the record; never shown)
 * "expired" is NOT stored: an active listing whose `expiresAt` has passed is
 * expired (computed in queries, like offers), and the seller can renew it.
 */
export const LISTING_STATUS = Object.freeze({
  DRAFT: 'draft',
  PENDING: 'pending',
  CHANGES_REQUESTED: 'changes_requested',
  ACTIVE: 'active',
  REJECTED: 'rejected',
  SOLD: 'sold',
  RENTED: 'rented',
  SUSPENDED: 'suspended',
  REMOVED: 'removed',
});
/** Days a listing stays up after approval (or renewal). */
export const LISTING_DAYS = 60;
export const MAX_PHOTOS = 10;
export const LISTING_LIMITS = Object.freeze({ perDay: 5, open: 30 });

const imageSchema = new mongoose.Schema(
  { url: { type: String, required: true }, publicId: { type: String, required: true } },
  { _id: false },
);

const listingSchema = new mongoose.Schema(
  {
    sellerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    title: { type: String, required: true, trim: true, maxlength: 90 },
    description: { type: String, required: true, trim: true, maxlength: 3000 },
    category: { type: String, required: true }, // key in marketplace.categories.js
    subcategory: { type: String, required: true },
    listingType: { type: String, enum: LISTING_TYPES, required: true },
    // INR. Optional only for services ("price on inspection").
    price: { type: Number, min: 0, max: 1_000_000_000 },
    priceUnit: { type: String, required: true }, // total | month | day | hour | visit | job
    negotiable: { type: Boolean, default: false },
    condition: { type: String, enum: CONDITIONS },
    images: {
      type: [imageSchema],
      default: [],
      validate: [(v) => v.length <= MAX_PHOTOS, `At most ${MAX_PHOTOS} photos`],
    },
    location: {
      area: { type: String, required: true, trim: true, maxlength: 80 },
      line: { type: String, trim: true, maxlength: 160 }, // street / landmark (hostels and rentals only)
      city: { type: String, trim: true, maxlength: 80, default: 'Guntur' },
      state: { type: String, trim: true, maxlength: 60, default: 'Andhra Pradesh' },
      pincode: { type: String, trim: true, match: /^\d{6}$/ },
    },
    // Category details (bedrooms, brand, year...). Checked against the category's fields in the service.
    attributes: { type: mongoose.Schema.Types.Mixed, default: {} },
    declaration: { type: Boolean, default: false }, // animal / seed statement confirmed by the seller
    // Never sent in public responses: revealed to signed-in people on request (rate limited).
    contact: {
      phone: { type: String, required: true, trim: true, maxlength: 20 },
      whatsapp: { type: String, trim: true, maxlength: 20 },
      name: { type: String, trim: true, maxlength: 60 }, // the owner to ask for (hostels and rentals); public, unlike the numbers
    },
    status: { type: String, enum: Object.values(LISTING_STATUS), default: LISTING_STATUS.PENDING },
    featured: { type: Boolean, default: false },
    favouritesCount: { type: Number, default: 0, min: 0 },
    viewsCount: { type: Number, default: 0, min: 0 },
    contactCount: { type: Number, default: 0, min: 0 },
    submittedAt: { type: Date },
    publishedAt: { type: Date },
    expiresAt: { type: Date },
    closedAt: { type: Date }, // sold / rented
    rejectionReason: { type: String, trim: true, maxlength: 500 },
    reviewNote: { type: String, trim: true, maxlength: 500 }, // what the admin asked to change (changes_requested)
    statusChangedAt: { type: Date }, // set on every status change (pre-save hook below)
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    reviewedAt: { type: Date },
    moderation: moderationField, // admin suspension record (never public)
    isSeed: { type: Boolean, default: false },
  },
  { timestamps: true },
);

// Public browsing: status + expiry first, then the filters people use.
listingSchema.index({ status: 1, expiresAt: 1 });
listingSchema.index({ status: 1, category: 1, subcategory: 1, createdAt: -1 });
listingSchema.index({ status: 1, category: 1, price: 1 });
listingSchema.index({ status: 1, listingType: 1, createdAt: -1 });
listingSchema.index({ status: 1, 'location.area': 1, createdAt: -1 });
listingSchema.index({ status: 1, featured: 1, createdAt: -1 });
listingSchema.index({ status: 1, createdAt: -1 });
listingSchema.index({ status: 1, price: 1 });
listingSchema.index({ title: 'text', description: 'text' }, { weights: { title: 5, description: 1 }, name: 'listing_text' });
// Seller dashboard, daily limit and the admin queue.
listingSchema.index({ sellerId: 1, status: 1, updatedAt: -1 });
listingSchema.index({ sellerId: 1, createdAt: -1 });
listingSchema.index({ status: 1, submittedAt: 1 });

// Every status change is time-stamped, whoever made it (seller, admin review or moderation).
listingSchema.pre('save', function stampStatusChange() {
  if (this.isNew || this.isModified('status')) this.statusChangedAt = new Date();
});

export const Listing = mongoose.models.Listing ?? mongoose.model('Listing', listingSchema, 'market_listings');
