import mongoose from 'mongoose';
import { AppError } from '../../common/errors/index.js';
import { User } from '../users/users.model.js';
import { Post, PostComment } from '../community/community.model.js';
import { Listing } from '../marketplace/marketplace.model.js';
import { News } from '../news/news.model.js';
import { Event } from '../events/events.model.js';
import { Offer } from '../offers/offers.model.js';
import { Report } from '../reports/reports.model.js';
import { Business } from '../businesses/businesses.model.js';
import { Review } from '../reviews/reviews.model.js';
import { ModerationAudit } from '../moderation/audit.model.js';
import { AdminAudit } from '../access/adminAudit.model.js';
import { getAdminUser } from '../users/users.service.js';
import { listAudit } from '../access/access.service.js';

const DAY = 86_400_000;
const IST = '+05:30';

/** Counts per India calendar day for the last `days` days (oldest first, zero-filled). */
async function perDay(Model, match, days, now) {
  const from = new Date(now - days * DAY);
  const rows = await Model.aggregate([
    { $match: { ...match, createdAt: { $gte: from } } },
    { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: IST } }, n: { $sum: 1 } } },
  ]);
  const byDay = new Map(rows.map((r) => [r._id, r.n]));
  const out = [];
  for (let i = days - 1; i >= 0; i -= 1) {
    const day = new Date(now - i * DAY + 5.5 * 3_600_000).toISOString().slice(0, 10);
    out.push({ day, count: byDay.get(day) ?? 0 });
  }
  return out;
}

/**
 * The admin dashboard: real counts, 30-day trends and recent activity.
 * Every number is a database count at request time; nothing is estimated.
 * Recent admin changes are only included for people allowed to see the audit log.
 */
export async function overview(user, { days = 30 } = {}, now = Date.now()) {
  const nowDate = new Date(now);
  const [
    usersTotal,
    usersActive,
    usersNew7,
    usersNew30,
    usersSuspended,
    posts,
    listings,
    listingsPending,
    newsPublished,
    eventsUpcoming,
    eventsPending,
    offersActive,
    reportsOpen,
    businessesPending,
  ] = await Promise.all([
    User.countDocuments(),
    User.countDocuments({ lastActiveAt: { $gte: new Date(now - 30 * DAY) } }),
    User.countDocuments({ createdAt: { $gte: new Date(now - 7 * DAY) } }),
    User.countDocuments({ createdAt: { $gte: new Date(now - 30 * DAY) } }),
    User.countDocuments({ status: 'blocked' }),
    Post.countDocuments({ status: 'published' }),
    Listing.countDocuments({ status: 'active' }),
    Listing.countDocuments({ status: 'pending' }),
    News.countDocuments({ status: 'published' }),
    Event.countDocuments({ status: 'published', endAt: { $gt: nowDate } }),
    Event.countDocuments({ status: 'pending_review' }),
    Offer.countDocuments({ status: 'published', validFrom: { $lte: nowDate }, validTo: { $gte: nowDate } }),
    Report.countDocuments({ status: 'open' }),
    Business.countDocuments({ status: 'pending' }),
  ]);

  const has = (perm) => user.permissions.includes(perm);
  const canAudit = has('audit.view');
  const canModerate = has('moderation.manage');
  const canUsers = has('users.view');
  const canReports = has('reports.manage');

  const [registrations, postsTrend, listingsTrend, reportsTrend] = await Promise.all([
    perDay(User, {}, days, now),
    perDay(Post, {}, days, now),
    perDay(Listing, {}, days, now),
    canReports ? perDay(Report, {}, days, now) : null,
  ]);
  // Figures tied to a module are only sent to people who work in it (null otherwise).
  const only = (allowed, value) => (allowed ? value : null);
  const [recentUsers, recentPosts, recentModeration, recentAdmin] = await Promise.all([
    canUsers ? User.find().sort({ createdAt: -1 }).limit(6).select('name email avatarUrl role createdAt').lean() : [],
    Post.find({ status: 'published' }).sort({ createdAt: -1 }).limit(5).select('kind text authorId createdAt').lean(),
    canModerate ? ModerationAudit.find().sort({ createdAt: -1 }).limit(5).lean() : [],
    canAudit ? AdminAudit.find().sort({ createdAt: -1 }).limit(5).lean() : [],
  ]);
  // Recently added content across the app, newest first, for the modules this person manages.
  const latest = (allowed, Model, type, nameField) =>
    allowed ? Model.find().sort({ createdAt: -1 }).limit(6).select(`${nameField} status createdAt`).lean().then((rows) => rows.map((r) => ({ type, id: String(r._id), title: r[nameField] ?? '', status: r.status, createdAt: r.createdAt }))) : [];
  const recentContent = (
    await Promise.all([
      latest(has('marketplace.manage'), Listing, 'listing', 'title'),
      latest(has('events.manage'), Event, 'event', 'title'),
      latest(has('businesses.manage'), Business, 'business', 'name'),
      latest(has('moderation.manage'), Offer, 'offer', 'title'),
    ])
  )
    .flat()
    .sort((x, y) => new Date(y.createdAt) - new Date(x.createdAt))
    .slice(0, 8);
  const moderators = new Map(
    (await User.find({ _id: { $in: recentModeration.map((m) => m.adminId) } }).select('name').lean()).map((u) => [String(u._id), u.name]),
  );

  return {
    generatedAt: nowDate,
    counts: {
      usersTotal,
      usersActive,
      usersNew7,
      usersNew30,
      usersSuspended: only(canUsers, usersSuspended),
      posts,
      listings,
      newsPublished,
      eventsUpcoming,
      offersActive,
      reportsOpen: only(canReports, reportsOpen),
    },
    queues: {
      reportsOpen: only(canReports, reportsOpen),
      listingsPending: only(has('marketplace.manage'), listingsPending),
      eventsPending: only(has('events.manage'), eventsPending),
      businessesPending: only(has('businesses.manage'), businessesPending),
    },
    trends: { days, registrations, posts: postsTrend, listings: listingsTrend, reports: reportsTrend },
    recent: {
      content: recentContent,
      registrations: recentUsers.map((u) => ({ id: String(u._id), name: u.name, email: u.email ?? null, avatarUrl: u.avatarUrl ?? null, role: u.role, createdAt: u.createdAt })),
      posts: recentPosts.map((p) => ({ id: String(p._id), kind: p.kind, text: p.text.slice(0, 120), createdAt: p.createdAt })),
      moderation: recentModeration.map((m) => ({
        id: String(m._id),
        action: m.action,
        contentType: m.contentType,
        title: m.title ?? null,
        by: moderators.get(String(m.adminId)) ?? null,
        createdAt: m.createdAt,
      })),
      adminChanges: recentAdmin.map((a) => ({
        id: String(a._id),
        action: a.action,
        actorName: a.actorName ?? null,
        targetLabel: a.targetLabel ?? null,
        before: a.before ?? null,
        after: a.after ?? null,
        result: a.result,
        createdAt: a.createdAt,
      })),
    },
  };
}

/**
 * One user for admins: account (no secrets), what they have created, and the
 * account history (role and status changes) when the viewer may see the audit log.
 */
export async function userDetail(viewer, id) {
  if (!mongoose.isValidObjectId(id)) throw AppError.notFound('User not found.');
  const account = await getAdminUser(id);
  const uid = new mongoose.Types.ObjectId(id);
  const [postCount, commentCount, listingCount, reviewCount, businessCount, reportsFiled, posts, listings, businesses] = await Promise.all([
    Post.countDocuments({ authorId: uid }),
    PostComment.countDocuments({ authorId: uid }),
    Listing.countDocuments({ sellerId: uid }),
    Review.countDocuments({ userId: uid }),
    Business.countDocuments({ ownerId: uid }),
    Report.countDocuments({ reporterId: uid }),
    Post.find({ authorId: uid }).sort({ createdAt: -1 }).limit(5).select('kind text status createdAt').lean(),
    Listing.find({ sellerId: uid }).sort({ createdAt: -1 }).limit(5).select('title status price createdAt').lean(),
    Business.find({ ownerId: uid }).sort({ createdAt: -1 }).limit(5).select('name slug status').lean(),
  ]);
  const history = viewer.permissions.includes('audit.view') ? (await listAudit({ targetType: 'user', targetId: id, limit: 20 })).items : null;
  return {
    account,
    counts: { posts: postCount, comments: commentCount, listings: listingCount, reviews: reviewCount, businesses: businessCount, reportsFiled },
    content: {
      posts: posts.map((p) => ({ id: String(p._id), kind: p.kind, text: p.text.slice(0, 140), status: p.status, createdAt: p.createdAt })),
      listings: listings.map((l) => ({ id: String(l._id), title: l.title, status: l.status, price: l.price ?? null, createdAt: l.createdAt })),
      businesses: businesses.map((b) => ({ id: String(b._id), name: b.name, slug: b.slug, status: b.status })),
    },
    history,
  };
}
