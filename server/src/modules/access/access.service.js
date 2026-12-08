import { AppError } from '../../common/errors/index.js';
import { getPagination, buildMeta } from '../../common/utils/pagination.js';
import { User } from '../users/users.model.js';
import { Role } from './role.model.js';
import { AdminAudit, ADMIN_AUDIT_ACTIONS } from './adminAudit.model.js';
import { BUILT_IN, BUILT_IN_ROLES, PERMISSION_GROUPS, PERMISSIONS, isBuiltInRole, isPermission } from './permissions.js';

/* ------------------------------------------------------------------ roles */

/**
 * Custom roles, kept in memory for a short while (they change rarely) and
 * reloaded at once on this server after every role write. Another API
 * instance follows within CUSTOM_TTL_MS.
 */
const CUSTOM_TTL_MS = 30_000;
let custom = { at: 0, map: new Map() };

export function invalidateRoles() {
  custom = { at: 0, map: new Map() };
}

async function customRoles() {
  if (Date.now() - custom.at < CUSTOM_TTL_MS) return custom.map;
  const docs = await Role.find().lean();
  custom = { at: Date.now(), map: new Map(docs.map((d) => [d.key, d])) };
  return custom.map;
}

/** The role definition for a key: built-in, custom, or null (unknown = no permissions). */
export async function findRole(key) {
  if (!key) return null;
  if (BUILT_IN.has(key)) return BUILT_IN.get(key);
  return (await customRoles()).get(key) ?? null;
}

/** Permissions a role grants. Only catalogue permissions count; an unknown role grants nothing. */
export async function permissionsOf(roleKey) {
  const role = await findRole(roleKey);
  return (role?.permissions ?? []).filter(isPermission);
}

/** Does this signed-in user (req.user, with permissions resolved by authenticate) hold the permission? */
export const can = (user, permission) => Boolean(user?.permissions?.includes(permission));

/** Staff = holds at least one permission, i.e. may open the admin area. */
export const isStaff = (user) => Boolean(user?.permissions?.length);

const within = (perms, actorPerms) => perms.every((p) => actorPerms.includes(p));

const roleView = (r, counts) => ({
  key: r.key,
  name: r.name,
  description: r.description ?? '',
  permissions: [...(r.permissions ?? [])],
  builtIn: isBuiltInRole(r.key),
  rank: r.rank ?? 20,
  userCount: counts?.get(r.key) ?? 0,
  updatedAt: r.updatedAt ?? null,
});

export async function listRoles() {
  const [customs, counts] = await Promise.all([
    customRoles(),
    User.aggregate([{ $group: { _id: '$role', n: { $sum: 1 } } }]).then((rows) => new Map(rows.map((x) => [x._id, x.n]))),
  ]);
  return [...BUILT_IN_ROLES, ...[...customs.values()].sort((a, b) => a.name.localeCompare(b.name))].map((r) => roleView(r, counts));
}

export function permissionCatalogue() {
  return PERMISSION_GROUPS;
}

/* ------------------------------------------------------------------ audit */

/** Write one admin audit entry. Never throws into the caller's flow for a denied entry. */
export async function recordAudit(actor, entry) {
  const doc = {
    actorId: actor.id,
    actorName: actor.name,
    actorRole: actor.role,
    ...entry,
  };
  if (entry.result === 'denied') {
    await AdminAudit.create(doc).catch(() => {});
    return;
  }
  await AdminAudit.create(doc);
}

/** Refuse a sensitive change: record the attempt, then throw 403. */
async function deny(actor, entry, message) {
  await recordAudit(actor, { ...entry, result: 'denied', note: message.slice(0, 200) });
  throw AppError.forbidden(message);
}

export async function listAudit({ action, targetType, targetId, actorId, page, limit }) {
  const filter = {};
  if (action) filter.action = action;
  if (targetType) filter.targetType = targetType;
  if (targetId) filter.targetId = targetId;
  if (actorId) filter.actorId = actorId;
  const p = getPagination({ page, limit });
  const [items, total] = await Promise.all([
    AdminAudit.find(filter).sort({ createdAt: -1, _id: -1 }).skip(p.skip).limit(p.limit).lean(),
    AdminAudit.countDocuments(filter),
  ]);
  return {
    items: items.map((a) => ({
      id: String(a._id),
      actor: { id: String(a.actorId), name: a.actorName ?? null, role: a.actorRole ?? null },
      action: a.action,
      targetType: a.targetType,
      targetId: a.targetId,
      targetLabel: a.targetLabel ?? null,
      before: a.before ?? null,
      after: a.after ?? null,
      result: a.result,
      note: a.note ?? null,
      createdAt: a.createdAt,
    })),
    meta: buildMeta({ ...p, total }),
  };
}

export { ADMIN_AUDIT_ACTIONS };

/* ------------------------------------------------- custom role management */

function slugKey(name) {
  const base = name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32);
  return /^[a-z]/.test(base) ? base : `role_${base}`.slice(0, 32);
}

const uniquePerms = (perms) => [...new Set(perms)].filter(isPermission).sort((a, b) => PERMISSIONS.indexOf(a) - PERMISSIONS.indexOf(b));

/**
 * Create a custom role. Needs roles.manage (checked by the route) and may only
 * hold permissions the creator holds, so nobody can mint more power than they have.
 */
export async function createRole(actor, { name, description = '', permissions }) {
  const perms = uniquePerms(permissions);
  const entry = { action: 'role.create', targetType: 'role', targetId: slugKey(name) || 'role', targetLabel: name, after: { name, permissions: perms } };
  if (!within(perms, actor.permissions)) await deny(actor, entry, 'You can only give a role permissions you have yourself.');
  let key = slugKey(name);
  if (!key || key.length < 2) throw AppError.validation('Choose a longer role name.', [{ field: 'body.name', message: 'Too short' }]);
  if (isBuiltInRole(key) || (await Role.exists({ key }))) key = `${key.slice(0, 28)}_${Date.now().toString(36).slice(-4)}`;
  const nameTaken = BUILT_IN_ROLES.some((r) => r.name.toLowerCase() === name.trim().toLowerCase()) || (await Role.exists({ name: name.trim() }).collation({ locale: 'en', strength: 2 }));
  if (nameTaken) throw AppError.conflict('A role with this name already exists.', [{ field: 'body.name', message: 'Name in use' }]);
  const doc = await Role.create({ key, name: name.trim(), description, permissions: perms, createdBy: actor.id, updatedBy: actor.id });
  invalidateRoles();
  await recordAudit(actor, { ...entry, targetId: key, result: 'success' });
  return roleView(doc.toObject());
}

export async function updateRole(actor, key, { name, description, permissions }) {
  const entryBase = { action: 'role.update', targetType: 'role', targetId: key };
  if (isBuiltInRole(key)) await deny(actor, { ...entryBase, targetLabel: BUILT_IN.get(key).name }, 'Built-in roles cannot be changed.');
  const role = await Role.findOne({ key });
  if (!role) throw AppError.notFound('Role not found.');
  const before = { name: role.name, description: role.description, permissions: [...role.permissions] };
  const next = {
    name: name?.trim() ?? role.name,
    description: description ?? role.description,
    permissions: permissions ? uniquePerms(permissions) : [...role.permissions],
  };
  const entry = { ...entryBase, targetLabel: role.name, before, after: next };
  // Both what the role had and what it will have must be within the editor's own permissions.
  if (!within(before.permissions, actor.permissions) || !within(next.permissions, actor.permissions)) {
    await deny(actor, entry, 'You can only edit roles within your own permissions.');
  }
  if (next.name.toLowerCase() !== role.name.toLowerCase()) {
    const taken =
      BUILT_IN_ROLES.some((r) => r.name.toLowerCase() === next.name.toLowerCase()) ||
      (await Role.exists({ name: next.name, key: { $ne: key } }).collation({ locale: 'en', strength: 2 }));
    if (taken) throw AppError.conflict('A role with this name already exists.', [{ field: 'body.name', message: 'Name in use' }]);
  }
  Object.assign(role, next, { updatedBy: actor.id });
  await role.save();
  invalidateRoles();
  await recordAudit(actor, { ...entry, result: 'success' });
  const counts = new Map([[key, await User.countDocuments({ role: key })]]);
  return roleView(role.toObject(), counts);
}

export async function deleteRole(actor, key) {
  const entryBase = { action: 'role.delete', targetType: 'role', targetId: key };
  if (isBuiltInRole(key)) await deny(actor, { ...entryBase, targetLabel: BUILT_IN.get(key).name }, 'Built-in roles cannot be deleted.');
  const role = await Role.findOne({ key }).lean();
  if (!role) throw AppError.notFound('Role not found.');
  const entry = { ...entryBase, targetLabel: role.name, before: { name: role.name, permissions: role.permissions } };
  if (!within(role.permissions, actor.permissions)) await deny(actor, entry, 'You can only delete roles within your own permissions.');
  const users = await User.countDocuments({ role: key });
  if (users) throw AppError.conflict(`${users} ${users === 1 ? 'person has' : 'people have'} this role. Give them another role first.`);
  await Role.deleteOne({ key });
  invalidateRoles();
  await recordAudit(actor, { ...entry, result: 'success' });
  return { key, deleted: true };
}

/* ------------------------------------------- account changes (role/status) */

/**
 * Rules for changing someone else's account (enforced here, on the server):
 *  - nobody changes their own role or suspends themselves;
 *  - you may only act on accounts whose role is within your own permissions
 *    (so an Admin can never touch a Super Admin);
 *  - you may only give a role whose permissions are all within your own.
 * Every refusal and every change is written to the admin audit log.
 */
export async function assertCanChangeAccount(actor, target, { role, status }) {
  const targetPerms = await permissionsOf(target.role);
  const label = `${target.name}${target.email ? ` <${target.email}>` : ''}`.slice(0, 120);
  const base = { targetType: 'user', targetId: String(target._id), targetLabel: label };

  if (role !== undefined && role !== target.role) {
    const entry = { ...base, action: 'user.role_change', before: { role: target.role }, after: { role } };
    if (!actor.permissions.includes('users.assign_roles')) await deny(actor, entry, 'You do not have permission to assign roles.');
    if (String(actor.id) === String(target._id)) await deny(actor, entry, 'You cannot change your own role.');
    const next = await findRole(role);
    if (!next) throw AppError.validation('Unknown role.', [{ field: 'body.role', message: 'Unknown role' }]);
    if (!within(targetPerms, actor.permissions)) await deny(actor, entry, "You cannot change the role of someone with more access than you.");
    if (!within(next.permissions, actor.permissions)) await deny(actor, entry, 'You cannot give a role with more access than your own.');
  }
  if (status !== undefined && status !== target.status) {
    const entry = { ...base, action: status === 'blocked' ? 'user.suspend' : 'user.reactivate', before: { status: target.status }, after: { status } };
    if (!actor.permissions.includes('users.manage')) await deny(actor, entry, 'You do not have permission to suspend or reactivate accounts.');
    if (String(actor.id) === String(target._id)) await deny(actor, entry, 'You cannot suspend your own account.');
    if (!within(targetPerms, actor.permissions)) await deny(actor, entry, 'You cannot suspend someone with more access than you.');
  }
}

/**
 * Removing an account: needs users.manage, never your own account, never someone
 * with more access than you. Refusals are recorded like the other account changes.
 */
export async function assertCanRemoveAccount(actor, target) {
  const label = `${target.name}${target.email ? ` <${target.email}>` : ''}`.slice(0, 120);
  const entry = { targetType: 'user', targetId: String(target._id), targetLabel: label, action: 'user.delete', before: { status: target.status, role: target.role } };
  if (!actor.permissions.includes('users.manage')) await deny(actor, entry, 'You do not have permission to remove accounts.');
  if (String(actor.id) === String(target._id)) await deny(actor, entry, 'You cannot remove your own account.');
  if (!within(await permissionsOf(target.role), actor.permissions)) await deny(actor, entry, 'You cannot remove someone with more access than you.');
}

/** Audit the changes that were made (after the write succeeded). */
export async function recordAccountChanges(actor, before, after, reason) {
  const label = `${before.name}${before.email ? ` <${before.email}>` : ''}`.slice(0, 120);
  const base = { targetType: 'user', targetId: String(before._id), targetLabel: label, result: 'success', note: reason || undefined };
  if (after.role !== before.role) await recordAudit(actor, { ...base, action: 'user.role_change', before: { role: before.role }, after: { role: after.role } });
  if (after.status !== before.status) {
    await recordAudit(actor, {
      ...base,
      action: after.status === 'blocked' ? 'user.suspend' : 'user.reactivate',
      before: { status: before.status },
      after: { status: after.status },
    });
  }
}
