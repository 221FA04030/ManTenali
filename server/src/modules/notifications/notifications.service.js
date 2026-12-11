import mongoose from 'mongoose';
import { Notification, NOTIFICATION_TYPES } from './notifications.model.js';
import { AppError } from '../../common/errors/index.js';
import { getPagination, buildMeta } from '../../common/utils/pagination.js';

/**
 * Record a notification for `userId`. A failure here never undoes or fails the
 * action that caused it (an approval stays approved): it is logged (type and
 * error only, no personal data) and the action's response is sent as usual.
 */
export async function notify(userId, { type, listingId, title, category }) {
  if (!NOTIFICATION_TYPES.includes(type)) throw new Error(`Unknown notification type: ${type}`);
  try {
    await Notification.create({ userId, type, listingId, title: title ? String(title).slice(0, 160) : undefined, category });
  } catch (err) {
    process.stderr.write(`${JSON.stringify({ level: 'error', msg: 'notification not saved', type, error: err?.message })}\n`);
  }
}

const shape = (n) => ({
  id: String(n._id),
  type: n.type,
  listingId: String(n.listingId),
  title: n.title ?? '',
  category: n.category ?? null,
  read: Boolean(n.readAt),
  createdAt: n.createdAt,
});

/** The signed-in person's notifications, newest first. */
export async function listMine(user, { page, limit } = {}) {
  const p = getPagination({ page, limit });
  const filter = { userId: user.id };
  const [items, total, unread] = await Promise.all([
    Notification.find(filter).sort({ createdAt: -1, _id: -1 }).skip(p.skip).limit(p.limit).lean(),
    Notification.countDocuments(filter),
    Notification.countDocuments({ ...filter, readAt: { $exists: false } }),
  ]);
  return { items: items.map(shape), meta: { ...buildMeta({ page: p.page, limit: p.limit, total }), unread } };
}

export async function unreadCount(user) {
  return { unread: await Notification.countDocuments({ userId: user.id, readAt: { $exists: false } }) };
}

/** Mark one of my notifications read (someone else's: 404, so ids can't be probed). */
export async function markRead(user, id, now = new Date()) {
  if (!mongoose.isValidObjectId(id)) throw AppError.notFound('Notification not found.');
  const n = await Notification.findOneAndUpdate({ _id: id, userId: user.id }, { $set: { readAt: now } }, { new: true }).lean();
  if (!n) throw AppError.notFound('Notification not found.');
  return shape(n);
}

export async function markAllRead(user, now = new Date()) {
  const r = await Notification.updateMany({ userId: user.id, readAt: { $exists: false } }, { $set: { readAt: now } });
  return { updated: r.modifiedCount };
}

/** Clean-up when a listing is deleted permanently or an account is removed. */
export const removeForListing = (listingId) => Notification.deleteMany({ listingId });
export const removeForUser = (userId) => Notification.deleteMany({ userId });
