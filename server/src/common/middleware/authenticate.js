import { AppError } from '../errors/index.js';
import { SESSION_COOKIE, verifySessionToken } from '../utils/jwt.js';
import { findAuthUser, touchLastActive } from '../../modules/users/users.service.js';
import { isEmailVerified } from '../../modules/users/users.model.js';
import { permissionsOf } from '../../modules/access/access.service.js';

/**
 * Resolve the session cookie into { id, role, name }. The user's role and status
 * are checked on every request (from a 15 s in-memory copy that every user write
 * clears), so role changes and blocks take effect immediately.
 */
async function resolveUser(req) {
  const payload = verifySessionToken(req.cookies?.[SESSION_COOKIE]);
  if (!payload?.sub) return { user: null };
  const user = await findAuthUser(payload.sub);
  if (!user) return { user: null };
  // Signed out everywhere since this token was issued (password reset).
  if ((payload.sv ?? 0) !== (user.sessionVersion ?? 0)) return { user: null };
  if (user.status === 'blocked') return { user: null, blocked: true };
  touchLastActive(user);
  // Permissions come only from the role stored on the server (never from the client).
  const permissions = await permissionsOf(user.role);
  const emailVerified = isEmailVerified(user);
  return { user: { id: String(user._id), role: user.role, name: user.name, permissions, emailVerified } };
}

function authenticateWith({ allowUnverified }) {
  return async function authenticate(req, _res, next) {
    try {
      const { user, blocked } = await resolveUser(req);
      if (blocked) return next(AppError.forbidden('This account has been blocked.'));
      if (!user) return next(AppError.unauthenticated());
      // An unconfirmed email/password account may only see who it is, resend the email and sign out.
      if (!user.emailVerified && !allowUnverified) return next(new AppError('EMAIL_NOT_VERIFIED'));
      req.user = user;
      return next();
    } catch (err) {
      return next(err);
    }
  };
}

/**
 * Requires a valid session from a confirmed account; attaches req.user or rejects with
 * 401, 403 FORBIDDEN (blocked) or 403 EMAIL_NOT_VERIFIED.
 */
export const authenticate = authenticateWith({ allowUnverified: false });

/** Like authenticate, but also lets an account that has not confirmed its email through. */
export const authenticateAllowUnverified = authenticateWith({ allowUnverified: true });

/** Attaches req.user when a valid session from a confirmed account exists; never rejects. */
export async function optionalAuthenticate(req, _res, next) {
  try {
    const { user } = await resolveUser(req);
    if (user?.emailVerified) req.user = user;
    return next();
  } catch (err) {
    return next(err);
  }
}

/** Role gate. Default is deny: routes must list the roles they allow. */
export function authorize(...roles) {
  const allowed = new Set(roles.flat());
  return (req, _res, next) => {
    if (!req.user) return next(AppError.unauthenticated());
    if (!allowed.has(req.user.role)) return next(AppError.forbidden());
    return next();
  };
}

/**
 * Permission gate: the signed-in user must hold at least one of the listed
 * permissions (from their server-side role). Default is deny.
 */
export function requirePermission(...permissions) {
  const wanted = permissions.flat();
  return (req, _res, next) => {
    if (!req.user) return next(AppError.unauthenticated());
    if (!wanted.some((p) => req.user.permissions?.includes(p))) return next(AppError.forbidden());
    return next();
  };
}

/** Admin area gate: any staff permission at all. Each route then asks for its own. */
export function requireStaff(req, _res, next) {
  if (!req.user) return next(AppError.unauthenticated());
  if (!req.user.permissions?.length) return next(AppError.forbidden());
  return next();
}
