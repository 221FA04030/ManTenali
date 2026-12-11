import { z } from 'zod';
import { imageRef, objectId, queryBool } from '../../common/utils/validators.js';
import { paginationFields } from '../../common/utils/pagination.js';
import { ATTRIBUTES, CONDITIONS, LISTING_TYPES, MARKET_CATEGORIES } from './marketplace.categories.js';
import { MAX_PHOTOS } from './marketplace.model.js';

const categoryKeys = MARKET_CATEGORIES.map((c) => c.key);
const slug = z.string().trim().regex(/^[a-z0-9-]{1,40}$/, 'Invalid subcategory');
const phone = z
  .string()
  .trim()
  .regex(/^\+?[\d\s-]{7,20}$/, 'Enter a valid phone number')
  .refine((v) => v.replace(/\D/g, '').length >= 10, 'Enter a valid phone number');

/**
 * Listing fields. Seller, status, counters, featuring and review fields are set
 * by the server (the strict schema rejects them). Category rules (allowed types,
 * required details, safety) are checked in the service against marketplace.categories.js.
 */
const fields = {
  title: z.string().trim().min(5, 'Write a title of at least 5 characters').max(90),
  description: z.string().trim().min(20, 'Describe it in at least 20 characters').max(3000),
  category: z.enum(categoryKeys),
  subcategory: slug,
  listingType: z.enum(LISTING_TYPES),
  price: z.union([z.number().int('Use whole rupees').min(0).max(1_000_000_000), z.null()]),
  priceUnit: z.string().trim().max(10),
  negotiable: z.boolean(),
  condition: z.union([z.enum(CONDITIONS), z.null()]),
  images: z.array(imageRef).max(MAX_PHOTOS),
  location: z.strictObject({
    area: z.string().trim().min(2, 'Choose an area or village').max(80),
    line: z.string().trim().max(160).optional(), // street / landmark: hostels and rentals
    city: z.string().trim().max(80).optional(),
    pincode: z.union([z.string().regex(/^\d{6}$/, '6-digit PIN code'), z.literal('')]).optional(),
  }),
  attributes: z.record(z.string().regex(/^[a-zA-Z]{1,30}$/), z.union([z.string().max(300), z.number(), z.boolean(), z.null(), z.array(z.string().max(40)).max(30)])),
  declaration: z.boolean(),
  contact: z.strictObject({
    phone,
    whatsapp: z.union([phone, z.literal('')]).optional(),
    name: z.string().trim().max(60).optional(), // the owner's name: hostels and rentals
  }),
};

const optional = Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, v.optional()]));

/** New listing: `submit: true` sends it for review, otherwise it is kept as a draft. */
export const createSchema = z.strictObject({
  ...optional,
  title: fields.title,
  description: fields.description,
  category: fields.category,
  subcategory: fields.subcategory,
  listingType: fields.listingType,
  location: fields.location,
  contact: fields.contact,
  submit: z.boolean().optional(),
});

/** Edit (owner). Editing a listing that was live sends it back for review. */
export const updateSchema = z
  .strictObject({ ...optional, submit: z.boolean().optional() })
  .refine((v) => Object.keys(v).length > 0, { message: 'Nothing to update' });

/** Seller actions on their own listing. */
export const statusSchema = z.strictObject({ status: z.enum(['sold', 'rented', 'renew', 'submit']) });

const sort = z.enum(['newest', 'price_asc', 'price_desc']).default('newest');

export const listQuery = z
  .strictObject({
    q: z.string().trim().max(100).optional(),
    category: z.enum(categoryKeys).optional(),
    subcategory: slug.optional(),
    listingType: z.enum(LISTING_TYPES).optional(),
    condition: z.enum([...CONDITIONS, 'used']).optional(), // "used": good, fair or for parts
    negotiable: queryBool.optional(),
    seller: objectId.optional(), // the seller's other ads
    area: z.string().trim().max(80).optional(),
    minPrice: z.coerce.number().int().min(0).optional(),
    maxPrice: z.coerce.number().int().min(0).optional(),
    featured: queryBool.optional(),
    // category details
    bedrooms: z.coerce.number().int().min(0).max(20).optional(),
    furnishing: z.enum(['unfurnished', 'semi_furnished', 'furnished']).optional(),
    brand: z.string().trim().max(60).optional(),
    fuel: z.enum(['petrol', 'diesel', 'electric', 'cng', 'lpg', 'hybrid']).optional(),
    minYear: z.coerce.number().int().min(1950).max(2100).optional(),
    breed: z.string().trim().max(60).optional(),
    // hostels and rents
    bhk: z.coerce.number().int().min(1).max(3).optional(), // 3: three or more
    hostelFor: z.enum(['boys', 'girls', 'co_living']).optional(),
    sharing: z.enum(['single', 'shared']).optional(),
    ac: z.enum(['ac', 'non_ac']).optional(),
    food: queryBool.optional(),
    facilities: z
      .string()
      .transform((v) => v.split(',').filter(Boolean))
      .pipe(z.array(z.enum(ATTRIBUTES.facilities.options)).max(13))
      .optional(),
    available: queryBool.optional(),
    postedBy: z.enum(['owner', 'broker']).optional(),
    sort,
    ...paginationFields,
  })
  .refine((q) => q.minPrice === undefined || q.maxPrice === undefined || q.maxPrice >= q.minPrice, {
    message: 'Maximum price must be at least the minimum',
    path: ['maxPrice'],
  });

export const suggestQuery = z.strictObject({ q: z.string().trim().min(2).max(60) });

export const idParams = z.strictObject({ id: objectId });

/* ---------- admin ---------- */
export const adminListQuery = z.strictObject({
  status: z.enum(['pending', 'active', 'rejected', 'changes_requested', 'suspended', 'sold', 'rented', 'expired', 'draft']).default('pending'),
  q: z.string().trim().max(100).optional(),
  featured: queryBool.optional(),
  // Admin views by feature: Hostels & Rentals (hostels, rooms), Bike & Car Rentals (vehicles + rent).
  category: z.preprocess((v) => (typeof v === 'string' ? v.split(',').filter(Boolean) : v), z.array(z.enum(categoryKeys)).min(1).max(5)).optional(),
  listingType: z.enum(LISTING_TYPES).optional(),
  ...paginationFields,
});
/** Admin edit of any ad: the same fields as the seller's edit; the ad keeps its status. */
export const adminUpdateSchema = z
  .strictObject({ ...optional })
  .refine((v) => Object.keys(v).length > 0, { message: 'Nothing to update' });
export const rejectSchema = z.strictObject({ reason: z.string().trim().min(5, 'Give a short reason (at least 5 characters)').max(500) });
export const requestChangesSchema = z.strictObject({ note: z.string().trim().min(5, 'Say what to change (at least 5 characters)').max(500) });
/** My Submissions: which tab, and the page. */
export const submissionsQuery = z.strictObject({
  filter: z.enum(['all', 'under_review', 'approved', 'rejected', 'changes_requested']).default('all'),
  category: z.enum(['product', 'bike-rental', 'car-rental', 'house', 'hostel']).optional(), // posting place
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export const suspendSchema = z.strictObject({ reason: z.string().trim().max(500).optional() });
export const featureSchema = z.strictObject({ featured: z.boolean() });
