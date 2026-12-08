import mongoose from 'mongoose';
import { moderationField } from '../../common/utils/moderation.js';
import { isOvernight } from '../../common/utils/hours.js';

export const BUSINESS_KINDS = Object.freeze(['shop', 'food', 'service']);
/**
 * draft     - saved but not submitted (or created by an admin, not yet live)
 * pending   - submitted by a user, waiting for admin review
 * published - approved / live (the ONLY status visible to the public)
 * rejected  - review rejected with a reason; the owner may edit and resubmit
 * hidden    - taken down by an admin
 * archived  - soft deleted
 */
export const BUSINESS_STATUS = Object.freeze({
  DRAFT: 'draft',
  PENDING: 'pending',
  PUBLISHED: 'published',
  REJECTED: 'rejected',
  HIDDEN: 'hidden',
  ARCHIVED: 'archived',
});
export const MAX_PHOTOS = 8;

/**
 * Food & Drinks types (stored in food.cuisines): what a food business serves, one or more.
 * Each is a category on the Food & Drinks screen; labels live in the client locale files.
 */
export const FOOD_TYPES = Object.freeze([
  'biryani',
  'south-indian',
  'north-indian',
  'fast-food',
  'pizza-burgers',
  'chinese',
  'snacks-street-food',
  'bakery-cakes',
  'sweets-desserts',
  'ice-cream',
  'fresh-juices',
  'milkshakes',
  'tea-coffee',
  'cool-drinks',
]);

/**
 * Cuisines of the earlier Food & Dining feature. Listings that use them stay valid and are
 * shown under the matching food types (no data migration); new choices use FOOD_TYPES.
 */
export const LEGACY_CUISINES = Object.freeze(['andhra', 'bakery-sweets', 'snacks-chaat', 'juices-beverages', 'cafe', 'multi-cuisine']);
export const FOOD_TYPE_ALIASES = Object.freeze({
  'south-indian': ['andhra'],
  'bakery-cakes': ['bakery-sweets'],
  'sweets-desserts': ['bakery-sweets'],
  'snacks-street-food': ['snacks-chaat'],
  'fresh-juices': ['juices-beverages'],
  'cool-drinks': ['juices-beverages'],
  'tea-coffee': ['cafe'],
});
/** Every stored value a food type matches: the type and the older cuisines shown under it. */
export const foodTypeValues = (type) => [type, ...(FOOD_TYPE_ALIASES[type] ?? [])];

export const FOOD_CUISINES = Object.freeze([...FOOD_TYPES, ...LEGACY_CUISINES]);
export const MENU_LIMITS = Object.freeze({ sections: 20, itemsPerSection: 60, totalItems: 200, maxPrice: 100_000 });

// Embedded: the menu is always read with its business (spec section 7).
const menuItemSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    price: { type: Number, required: true, min: 0, max: MENU_LIMITS.maxPrice }, // INR
    isVeg: { type: Boolean, default: false },
  },
  { _id: false },
);
const menuSectionSchema = new mongoose.Schema(
  {
    section: { type: String, required: true, trim: true, maxlength: 60 },
    items: { type: [menuItemSchema], default: [] },
  },
  { _id: false },
);

const imageSchema = new mongoose.Schema(
  { url: { type: String, required: true }, publicId: { type: String, required: true } },
  { _id: false },
);

// Embedded: hours are always read with their business.
const hoursSchema = new mongoose.Schema(
  {
    day: { type: Number, min: 0, max: 6, required: true }, // 0 = Sunday
    open: { type: String, match: /^([01]\d|2[0-3]):[0-5]\d$/ },
    close: { type: String, match: /^([01]\d|2[0-3]):[0-5]\d$/ },
    closed: { type: Boolean, default: false },
    overnight: { type: Boolean, default: false }, // derived: close <= open
  },
  { _id: false },
);

const businessSchema = new mongoose.Schema(
  {
    ownerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    // Normalised name used to detect duplicate listings in the same area.
    nameKey: { type: String, required: true },
    slug: { type: String, required: true, trim: true, lowercase: true, maxlength: 90 },
    categoryId: { type: mongoose.Schema.Types.ObjectId, ref: 'Category', required: true }, // main category
    subcategoryId: { type: mongoose.Schema.Types.ObjectId, ref: 'Category' }, // must belong to categoryId
    kind: { type: String, enum: BUSINESS_KINDS, required: true },
    description: { type: String, trim: true, maxlength: 2000 },
    tags: { type: [{ type: String, trim: true, maxlength: 40 }], default: [] },
    address: {
      line: { type: String, trim: true, maxlength: 200, required: true },
      area: { type: String, trim: true, maxlength: 80, required: true },
      pincode: { type: String, trim: true, match: /^\d{6}$/ },
    },
    location: {
      type: { type: String, enum: ['Point'], default: 'Point' },
      coordinates: { type: [Number], required: true }, // [lng, lat]
    },
    contact: {
      phone: { type: String, trim: true, maxlength: 20 },
      whatsapp: { type: String, trim: true, maxlength: 20 },
      email: { type: String, trim: true, lowercase: true, maxlength: 254 },
      website: { type: String, trim: true, maxlength: 300 },
    },
    openingHours: { type: [hoursSchema], default: [] },
    photos: {
      type: [imageSchema],
      default: [],
      validate: [(v) => v.length <= MAX_PHOTOS, `At most ${MAX_PHOTOS} photos`],
    },
    // Price range 1-3 (cheap / moderate / expensive) - mainly for food.
    priceRange: { type: Number, min: 1, max: 3 },
    // Only when kind = food (FR-FOOD-1).
    food: {
      type: new mongoose.Schema(
        {
          cuisines: { type: [{ type: String, enum: FOOD_CUISINES }], default: [] },
          isVegFriendly: { type: Boolean, default: false },
          menu: { type: [menuSectionSchema], default: [] },
        },
        { _id: false },
      ),
      default: undefined,
    },
    isVerified: { type: Boolean, default: false },
    verifiedAt: { type: Date },
    status: { type: String, enum: Object.values(BUSINESS_STATUS), default: BUSINESS_STATUS.DRAFT },
    isSeed: { type: Boolean, default: false },
    ratingAvg: { type: Number, default: 0, min: 0, max: 5 }, // denormalised, owned by reviews (Step 9)
    ratingCount: { type: Number, default: 0, min: 0 },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    // Self-submission review trail (never exposed on public endpoints).
    submittedAt: { type: Date },
    // Duplicate prevention (self-submitted listings go live without review):
    // submissionKey - one id per filled-in form, so a retried or double-clicked
    //   submit returns the listing already saved instead of creating another;
    // ownerDupKey   - one owner lists a name once per subcategory;
    // placeDupKey   - a name, area and phone together are listed once, by anyone.
    // The dup keys are derived below and exist only while the listing is
    // active, so archived or rejected listings never block a new one.
    submissionKey: { type: String, maxlength: 64 },
    ownerDupKey: { type: String },
    placeDupKey: { type: String },
    rejectionReason: { type: String, trim: true, maxlength: 500 },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    reviewedAt: { type: Date },
    moderation: moderationField, // admin archive record (never public)
  },
  { timestamps: true },
);

/** "Sri  Krishna Sweets!" -> "srikrishnasweets" (letters/digits in any script). */
export function normaliseName(name) {
  return String(name ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '');
}

/** Last 10 digits of a phone number ("+91 90000 10001" -> "9000010001"), or null. */
export function phoneKey(phone) {
  const digits = String(phone ?? '').replace(/\D/g, '');
  return digits.length >= 6 ? digits.slice(-10) : null;
}

/** Listings in these statuses do not block a new listing with the same details. */
export const NON_BLOCKING_STATUSES = Object.freeze(['archived', 'rejected']);

/** The duplicate keys for a listing (see the schema); null where they don't apply. */
export function dupKeys({ ownerId, nameKey, subcategoryId, categoryId, address, contact, status }) {
  if (NON_BLOCKING_STATUSES.includes(status) || !nameKey) return { ownerDupKey: null, placeDupKey: null };
  const area = String(address?.area ?? '').trim().toLowerCase();
  const phone = phoneKey(contact?.phone);
  return {
    ownerDupKey: ownerId ? `${ownerId}|${nameKey}|${subcategoryId ?? categoryId}` : null,
    placeDupKey: area && phone ? `${nameKey}|${area}|${phone}` : null,
  };
}

businessSchema.pre('validate', function derive(next) {
  for (const slot of this.openingHours ?? []) slot.overnight = !slot.closed && isOvernight(slot);
  if (this.isModified('name') || !this.nameKey) this.nameKey = normaliseName(this.name);
  const keys = dupKeys(this);
  this.ownerDupKey = keys.ownerDupKey ?? undefined;
  this.placeDupKey = keys.placeDupKey ?? undefined;
  next();
});

// Indexes from spec section 7 (+ sort helpers).
businessSchema.index({ slug: 1 }, { unique: true });
businessSchema.index({ location: '2dsphere' });
businessSchema.index(
  { name: 'text', tags: 'text', description: 'text' },
  { weights: { name: 5, tags: 3, description: 1 }, name: 'business_text' },
);
businessSchema.index({ status: 1, categoryId: 1, 'address.area': 1 });
businessSchema.index({ ownerId: 1 });
businessSchema.index({ status: 1, kind: 1 });
businessSchema.index({ status: 1, updatedAt: -1 });
businessSchema.index({ status: 1, ratingAvg: -1 });
businessSchema.index({ status: 1, subcategoryId: 1, 'address.area': 1 });
businessSchema.index({ nameKey: 1, 'address.area': 1 });
businessSchema.index({ ownerId: 1, status: 1 });
businessSchema.index({ status: 1, submittedAt: 1 });
// Database-level duplicate guards: two identical submissions racing each other
// cannot both be saved. Partial, so listings without a key are not affected.
businessSchema.index({ ownerId: 1, submissionKey: 1 }, { unique: true, partialFilterExpression: { submissionKey: { $exists: true } }, name: 'business_submission_once' });
businessSchema.index({ ownerDupKey: 1 }, { unique: true, partialFilterExpression: { ownerDupKey: { $exists: true } }, name: 'business_owner_dup' });
businessSchema.index({ placeDupKey: 1 }, { unique: true, partialFilterExpression: { placeDupKey: { $exists: true } }, name: 'business_place_dup' });
// Food filters (FR-FOOD-2): cuisine, price range, veg-friendly within published food businesses.
businessSchema.index({ status: 1, kind: 1, 'food.cuisines': 1 });
businessSchema.index({ status: 1, kind: 1, priceRange: 1 });

export const Business = mongoose.models.Business ?? mongoose.model('Business', businessSchema);
