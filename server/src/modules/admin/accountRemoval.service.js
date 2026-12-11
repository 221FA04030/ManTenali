import { User } from '../users/users.model.js';
import { invalidateSessionUsers } from '../users/users.service.js';
import { Post, PostComment, PostLike } from '../community/community.model.js';
import { Listing } from '../marketplace/marketplace.model.js';
import { Review } from '../reviews/reviews.model.js';
import { Favorite } from '../favorites/favorites.model.js';
import { Business } from '../businesses/businesses.model.js';
import * as moderationService from '../moderation/moderation.service.js';
import { removeForUser as removeNotificationsForUser } from '../notifications/notifications.service.js';
import { assertCanRemoveAccount, recordAudit } from '../access/access.service.js';
import { AppError } from '../../common/errors/index.js';

/**
 * Permanently remove a user account (admin). The person's own content goes with it
 * through the same permanent delete as moderation (each item logged, images released,
 * saves and open reports cleaned up): community posts and comments, Marketplace ads
 * and reviews. Their likes and saves are deleted. Businesses they own stay listed
 * (they are public directory entries) but lose the owner. The account record is
 * deleted, so every session of theirs stops working on the next request.
 */
export async function removeAccount(actor, id, reason) {
  const target = await User.findById(id).lean();
  if (!target) throw AppError.notFound('User not found.');
  await assertCanRemoveAccount(actor, target);

  const ids = async (Model, field) => (await Model.find({ [field]: target._id }).select('_id').lean()).map((d) => String(d._id));
  const [posts, comments, listings, reviews] = await Promise.all([
    ids(Post, 'authorId'),
    ids(PostComment, 'authorId'),
    ids(Listing, 'sellerId'),
    ids(Review, 'userId'),
  ]);
  const note = 'Account removed';
  // Posts first: deleting a post also deletes its comments, so skip comments that are already gone.
  for (const pid of posts) await moderationService.remove(actor, 'post', pid, note).catch(skipMissing);
  for (const cid of comments) await moderationService.remove(actor, 'comment', cid, note).catch(skipMissing);
  for (const lid of listings) await moderationService.remove(actor, 'listing', lid, note).catch(skipMissing);
  for (const rid of reviews) await moderationService.remove(actor, 'review', rid, note).catch(skipMissing);
  await Promise.all([
    PostLike.deleteMany({ userId: target._id }),
    Favorite.deleteMany({ userId: target._id }),
    removeNotificationsForUser(target._id),
    Business.updateMany({ ownerId: target._id }, { $unset: { ownerId: 1 } }),
  ]);
  await User.deleteOne({ _id: target._id });
  invalidateSessionUsers();

  const removed = { posts: posts.length, comments: comments.length, listings: listings.length, reviews: reviews.length };
  await recordAudit(actor, {
    action: 'user.delete',
    targetType: 'user',
    targetId: String(target._id),
    targetLabel: `${target.name}${target.email ? ` <${target.email}>` : ''}`.slice(0, 120),
    before: { status: target.status, role: target.role },
    after: { removed },
    result: 'success',
    note: reason || undefined,
  });
  return { id: String(target._id), deleted: true, removed };
}

const skipMissing = (err) => {
  if (err?.status !== 404 && err?.statusCode !== 404) throw err;
};
