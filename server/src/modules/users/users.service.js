import bcrypt from 'bcrypt';
import { caching } from '../../common/utils/cacheSwitch.js';
import { User, USER_STATUS } from './users.model.js';
import { AppError } from '../../common/errors/index.js';
import { getPagination, buildMeta } from '../../common/utils/pagination.js';
import { ROLES } from '../../config/constants.js';
import { escapeRegex } from '../../common/utils/validators.js';
import { assertOwnImageUrl } from '../media/media.service.js';
import { assertCanChangeAccount, findRole, permissionsOf, recordAccountChanges } from '../access/access.service.js';

const BCRYPT_COST = 12;


/** Shape returned to the user themselves. Never includes passwordHash or googleId. */
export function toSelf(user) {
  if (!user) return null;
  return {
    id: String(user._id),
    name: user.name,
    email: user.email ?? null,
    role: user.role,
    avatarUrl: user.avatarUrl ?? null,
    preferredArea: user.preferredArea ?? null,
    language: user.language,
    status: user.status,
    hasPassword: Boolean(user.passwordHash),
    hasGoogle: Boolean(user.googleId),
    createdAt: user.createdAt,
  };
}

/** toSelf plus what the person may do in the admin area (from their server-side role). */
export async function toSelfWithAccess(user) {
  const self = toSelf(user);
  if (!self) return null;
  const role = await findRole(user.role);
  return { ...self, roleName: role?.name ?? user.role, permissions: await permissionsOf(user.role) };
}

/** Shape shown to admins in user management. Never includes the password hash, Google id or tokens. */
export function toAdminView(user) {
  return {
    id: String(user._id),
    name: user.name,
    email: user.email ?? null,
    avatarUrl: user.avatarUrl ?? null,
    role: user.role,
    status: user.status,
    lastActiveAt: user.lastActiveAt ?? null,
    preferredArea: user.preferredArea ?? null,
    signIn: [user.googleId ? 'google' : null, user.passwordHash ? 'password' : null].filter(Boolean),
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

/** Public summary used when other modules show who wrote something. */
export function toPublicSummary(user) {
  if (!user) return null;
  return { id: String(user._id), name: user.name, avatarUrl: user.avatarUrl ?? null };
}

export const hashPassword = (plain) => bcrypt.hash(plain, BCRYPT_COST);

export async function verifyPassword(plain, hash) {
  if (!hash) return false;
  return bcrypt.compare(plain, hash);
}

export async function findById(id) {
  return User.findById(id).lean();
}

/**
 * Who is signed in: name, role and status, read on EVERY authenticated request
 * so role changes and blocks apply without waiting for the token to expire.
 * Kept in memory for SESSION_TTL_MS to save a database round trip per request.
 * Every user write in this module clears it, so a block or role change applies
 * at once on this server (another API instance follows within SESSION_TTL_MS).
 * Only these three fields are kept; never the password hash.
 */
const SESSION_TTL_MS = 15_000;
const sessionUsers = new Map(); // id -> { user, at, gen }
let sessionGen = 0;

export function invalidateSessionUsers() {
  sessionGen += 1;
  sessionUsers.clear();
}

export async function findAuthUser(id) {
  const key = String(id);
  if (caching.enabled) {
    const e = sessionUsers.get(key);
    if (e && e.gen === sessionGen && Date.now() - e.at < SESSION_TTL_MS) return e.user;
  }
  const gen = sessionGen;
  const user = (await User.findById(id).select('name role status lastActiveAt').lean()) ?? null;
  if (caching.enabled && gen === sessionGen) {
    if (sessionUsers.size >= 5000) sessionUsers.clear();
    sessionUsers.set(key, { user, at: Date.now(), gen });
  }
  return user;
}

/**
 * "Last active": stamped at most once an hour per person, in the background,
 * so it costs nothing on ordinary requests. Feeds the admin users table.
 */
const ACTIVE_STAMP_MS = 60 * 60_000;
export function touchLastActive(user) {
  const now = Date.now();
  if (user.lastActiveAt && now - new Date(user.lastActiveAt).getTime() < ACTIVE_STAMP_MS) return;
  user.lastActiveAt = new Date(now); // the cached copy too, so it is not written again soon
  User.updateOne({ _id: user._id }, { $set: { lastActiveAt: user.lastActiveAt } }, { timestamps: false }).catch(() => {});
}

/** The full own record (with whether a password is set), for the profile. */
export async function findSessionUser(id) {
  const user = await User.findById(id).select('+passwordHash').lean();
  return user ?? null;
}

export async function getSelf(id) {
  const user = await findSessionUser(id);
  if (!user) throw AppError.notFound('User not found.');
  return toSelfWithAccess(user);
}

export async function findByEmailWithPassword(email) {
  return User.findOne({ email: String(email).toLowerCase() }).select('+passwordHash').lean();
}

/** Registration always creates role "user" (no public path to owner/admin). */
export async function createWithPassword({ name, email, password }) {
  const existing = await User.exists({ email: email.toLowerCase() });
  if (existing) throw AppError.conflict('An account with this email already exists.', [{ field: 'body.email', message: 'Email already registered' }]);
  const passwordHash = await hashPassword(password);
  const user = await User.create({ name, email, passwordHash, role: ROLES.USER });
  return user.toObject();
}

/**
 * Google sign-in: find by googleId, else link to an existing account with the
 * same verified email, else create a new "user" account.
 */
export async function findOrCreateFromGoogle({ googleId, email, emailVerified, name, picture }) {
  const user = await User.findOne({ googleId }).select('+passwordHash').lean();
  if (user) return user;

  if (email && emailVerified) {
    const byEmail = await User.findOne({ email: email.toLowerCase() }).select('+passwordHash');
    if (byEmail) {
      if (byEmail.googleId && byEmail.googleId !== googleId) {
        throw AppError.conflict('This email is linked to a different Google account.');
      }
      byEmail.googleId = googleId;
      if (!byEmail.avatarUrl && picture) byEmail.avatarUrl = picture;
      await byEmail.save();
      return byEmail.toObject();
    }
  }

  const created = await User.create({
    name: name || (email ? email.split('@')[0] : 'ManaVignan member'),
    email: email && emailVerified ? email : undefined,
    googleId,
    avatarUrl: picture,
    role: ROLES.USER,
  });
  return created.toObject();
}

async function updateSelfWrite(id, changes) {
  // Avatars must be uploaded through our signed Cloudinary flow (spec security checklist).
  if (changes.avatarUrl) assertOwnImageUrl(changes.avatarUrl, 'avatar');
  const update = {};
  const unset = {};
  for (const [key, value] of Object.entries(changes)) {
    if (value === null || value === '') unset[key] = 1;
    else update[key] = value;
  }
  const user = await User.findByIdAndUpdate(
    id,
    { ...(Object.keys(update).length ? { $set: update } : {}), ...(Object.keys(unset).length ? { $unset: unset } : {}) },
    { new: true, runValidators: true },
  )
    .select('+passwordHash')
    .lean();
  if (!user) throw AppError.notFound('User not found.');
  return toSelfWithAccess(user);
}

const SORTS = {
  newest: { createdAt: -1, _id: -1 },
  oldest: { createdAt: 1, _id: 1 },
  name: { name: 1, _id: 1 },
  active: { lastActiveAt: -1, _id: -1 },
};
// Calendar days are India days (the app's town); "to" includes the whole day.
const istDayStart = (d) => new Date(`${d}T00:00:00+05:30`);

/** Admin: list, search, filter and sort users. */
export async function listUsers({ q, role, status, joinedFrom, joinedTo, sort = 'newest', page, limit }) {
  const filter = {};
  if (role) filter.role = role;
  if (status) filter.status = status;
  if (q) {
    const rx = new RegExp(escapeRegex(q.trim()), 'i');
    filter.$or = [{ name: rx }, { email: rx }];
  }
  if (joinedFrom || joinedTo) {
    filter.createdAt = {};
    if (joinedFrom) filter.createdAt.$gte = istDayStart(joinedFrom);
    if (joinedTo) filter.createdAt.$lt = new Date(istDayStart(joinedTo).getTime() + 86_400_000);
  }
  const p = getPagination({ page, limit });
  const [items, total] = await Promise.all([
    User.find(filter).select('+passwordHash').sort(SORTS[sort] ?? SORTS.newest).skip(p.skip).limit(p.limit).lean(),
    User.countDocuments(filter),
  ]);
  return { items: items.map(toAdminView), meta: buildMeta({ ...p, total }) };
}

/** Admin: one user's account (no secrets). Content and history are added by the admin module. */
export async function getAdminUser(id) {
  const user = await User.findById(id).select('+passwordHash').lean();
  if (!user) throw AppError.notFound('User not found.');
  return { ...toAdminView(user), language: user.language, hasAvatar: Boolean(user.avatarUrl) };
}

/**
 * Admin: change someone's role or suspend/reactivate them. Who may do what is
 * decided by access.service (own permissions, no self-changes, no acting on
 * anyone with more access); refusals and changes go to the admin audit log.
 */
async function adminUpdateUserWrite(actor, targetId, { role, status, reason }) {
  const before = await User.findById(targetId).lean();
  if (!before) throw AppError.notFound('User not found.');
  await assertCanChangeAccount(actor, before, { role, status });
  const update = {};
  if (role) update.role = role;
  if (status) update.status = status;
  const user = await User.findByIdAndUpdate(targetId, { $set: update }, { new: true, runValidators: true })
    .select('+passwordHash')
    .lean();
  if (!user) throw AppError.notFound('User not found.');
  await recordAccountChanges(actor, before, user, reason);
  return toAdminView(user);
}

/** Used by other services (e.g. assigning a business owner). */
export async function assertUserExists(id) {
  const user = await User.findById(id).lean();
  if (!user) throw AppError.validation('User does not exist.', [{ field: 'body.ownerId', message: 'Unknown user' }]);
  return user;
}

/** Promote a plain user to owner when an admin assigns them a business. */
async function ensureOwnerRoleWrite(id) {
  await User.updateOne({ _id: id, role: ROLES.USER }, { $set: { role: ROLES.OWNER } });
}

export async function getSummariesByIds(ids, { memberSince = false } = {}) {
  const users = await User.find({ _id: { $in: ids } }).select(memberSince ? 'name avatarUrl createdAt' : 'name avatarUrl').lean();
  return new Map(users.map((u) => [String(u._id), memberSince ? { ...toPublicSummary(u), memberSince: u.createdAt ?? null } : toPublicSummary(u)]));
}

/**
 * Local bootstrap only (npm run seed:admin): upsert one admin account.
 * Never reachable over HTTP.
 */
async function upsertAdminWrite({ email, password, name = 'ManaVignan Admin', role = ROLES.ADMIN }) {
  const passwordHash = await hashPassword(password);
  const user = await User.findOneAndUpdate(
    { email: email.toLowerCase() },
    {
      $set: { role, status: USER_STATUS.ACTIVE, passwordHash },
      $setOnInsert: { name, email: email.toLowerCase(), language: 'en' },
    },
    { upsert: true, new: true, runValidators: true },
  ).lean();
  return { id: String(user._id), email: user.email, role: user.role };
}

export async function countUsers() {
  return User.countDocuments();
}

/** Admin-only contact details (name + email) for moderation screens. Never use in public responses. */
export async function getAdminContactsByIds(ids) {
  const users = await User.find({ _id: { $in: ids } }).select('name email').lean();
  return new Map(users.map((u) => [String(u._id), { id: String(u._id), name: u.name, email: u.email ?? null }]));
}

/** Moderation dashboard author filter: ids of users whose name or email contains `q` (at most 200). */
export async function findIdsMatching(q, limit = 200) {
  const rx = new RegExp(escapeRegex(q.trim()), 'i');
  return (await User.find({ $or: [{ name: rx }, { email: rx }] }).select('_id').limit(limit).lean()).map((u) => u._id);
}

/* User writes clear the signed-in-user cache (role, status and name may change). */
const clearingSessions = (fn) => async (...args) => {
  try {
    return await fn(...args);
  } finally {
    invalidateSessionUsers();
  }
};
export const updateSelf = clearingSessions(updateSelfWrite);
export const adminUpdateUser = clearingSessions(adminUpdateUserWrite);
export const ensureOwnerRole = clearingSessions(ensureOwnerRoleWrite);
export const upsertAdmin = clearingSessions(upsertAdminWrite);

/**
 * Deploy-time bootstrap (npm run make:super-admin -- <email>): make one
 * existing account Super Admin. Never reachable over HTTP.
 */
async function promoteToSuperAdminWrite(email) {
  const user = await User.findOneAndUpdate(
    { email: String(email).toLowerCase() },
    { $set: { role: ROLES.SUPER_ADMIN, status: USER_STATUS.ACTIVE } },
    { new: true },
  ).lean();
  if (!user) return null;
  return { id: String(user._id), email: user.email, role: user.role };
}
export const promoteToSuperAdmin = clearingSessions(promoteToSuperAdminWrite);
