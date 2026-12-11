import { Bike, Building2, Car, Clock3, FileEdit, Hotel, ShoppingBag, CheckCircle2, XCircle, PauseCircle, Archive, MessageSquareWarning } from 'lucide-react';

/**
 * The user-facing submission statuses (server: marketplace.submissions.js). The app never
 * works one out by itself: it shows the status the server returned.
 *   tone   badge colours (words are always shown too, never colour alone)
 *   icon   badge icon
 */
export const STATUS_META = {
  DRAFT: { tone: 'bg-gray-100 text-gray-700', icon: FileEdit },
  UNDER_REVIEW: { tone: 'bg-amber-100 text-amber-900', icon: Clock3 },
  CHANGES_REQUESTED: { tone: 'bg-orange-100 text-orange-900', icon: MessageSquareWarning },
  REJECTED: { tone: 'bg-red-100 text-red-800', icon: XCircle },
  PUBLISHED: { tone: 'bg-primary-light text-primary-dark', icon: CheckCircle2 },
  EXPIRED: { tone: 'bg-gray-200 text-gray-800', icon: PauseCircle },
  CLOSED: { tone: 'bg-slate-800 text-white', icon: Archive },
  TAKEN_DOWN: { tone: 'bg-red-700 text-white', icon: XCircle },
};

/** The four posting places (server: submissionCategory). */
export const CATEGORY_META = {
  product: { icon: ShoppingBag },
  'bike-rental': { icon: Bike },
  'car-rental': { icon: Car },
  house: { icon: Building2 },
  hostel: { icon: Hotel },
};

/** Filter tabs (server: SUBMISSION_FILTERS) and the summary count each one shows. */
export const FILTERS = [
  { key: 'all', count: 'total' },
  { key: 'under_review', count: 'underReview' },
  { key: 'approved', count: 'approved' },
  { key: 'rejected', count: 'rejected' },
  { key: 'changes_requested', count: 'changesRequested' },
];

/** Posting-place filters: Bikes, Cars, Marketplace products, Rooms / Houses, Hostels. */
export const CATEGORY_FILTERS = ['bike-rental', 'car-rental', 'product', 'house', 'hostel'];

/**
 * The three steps (Submitted, Under review, Approved & published) for a status:
 * 'done' (green), 'current' (amber), 'failed' (red) or 'upcoming' (grey).
 * A later step is never shown done before the server says it happened.
 */
export function stepStates(sub) {
  switch (sub.status) {
    case 'DRAFT':
      return ['current', 'upcoming', 'upcoming'];
    case 'UNDER_REVIEW':
    case 'CHANGES_REQUESTED':
      return ['done', 'current', 'upcoming'];
    case 'REJECTED':
      return ['done', 'failed', 'upcoming'];
    case 'PUBLISHED':
    case 'EXPIRED':
    case 'CLOSED':
      return ['done', 'done', 'done'];
    case 'TAKEN_DOWN':
      return sub.approved ? ['done', 'done', 'failed'] : ['done', 'failed', 'upcoming'];
    default:
      return ['upcoming', 'upcoming', 'upcoming'];
  }
}

/** Where a submission's details open. */
export const submissionPath = (id) => `/profile/submissions/${id}`;
