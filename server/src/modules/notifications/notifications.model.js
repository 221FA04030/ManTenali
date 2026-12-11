import mongoose from 'mongoose';

/**
 * In-app notifications: one per real event that happened to something a person
 * submitted. Written only by the server, at the moment the event happens (never
 * for a transition that did not occur); readable and markable as read only by
 * the person it is for. The text is built by the app from `type` and the
 * listing title snapshot, so it shows in the reader's language.
 */
export const NOTIFICATION_TYPES = Object.freeze([
  'submission_received', // saved and waiting for admin review
  'submission_approved', // approved and live (approval publishes the ad at once)
  'submission_rejected', // not approved; the reason is in My Submissions
  'submission_changes_requested', // the admin asked for changes; the note is in My Submissions
  'submission_suspended', // taken down by an admin
  'submission_restored', // put back by an admin after a takedown
]);

/** Notifications are kept for 180 days. */
export const NOTIFICATION_TTL_SECONDS = 180 * 86_400;

const notificationSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    type: { type: String, enum: NOTIFICATION_TYPES, required: true },
    listingId: { type: mongoose.Schema.Types.ObjectId, ref: 'Listing', required: true },
    title: { type: String, trim: true, maxlength: 160 }, // snapshot of the listing title
    category: { type: String, trim: true, maxlength: 30 }, // submission category (product, bike-rental...)
    readAt: { type: Date },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

notificationSchema.index({ userId: 1, createdAt: -1 });
notificationSchema.index({ userId: 1, readAt: 1 });
notificationSchema.index({ listingId: 1 });
notificationSchema.index({ createdAt: 1 }, { expireAfterSeconds: NOTIFICATION_TTL_SECONDS });

export const Notification = mongoose.models.Notification ?? mongoose.model('Notification', notificationSchema, 'notifications');
