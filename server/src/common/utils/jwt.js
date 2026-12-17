import jwt from 'jsonwebtoken';
import { getEnv } from '../../config/env.js';

export const SESSION_COOKIE = 'mt_session';

const UNIT_MS = { s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000 };
export function durationToMs(value) {
  const match = /^(\d+)([smhd])$/.exec(value);
  return match ? Number(match[1]) * UNIT_MS[match[2]] : 7 * UNIT_MS.d;
}

/**
 * A session that was not "remembered" lives in a browser-session cookie, and its token is
 * capped at this length too, because some browsers restore session cookies after a restart.
 */
export const SHORT_SESSION = '12h';

const shorter = (a, b) => (durationToMs(a) <= durationToMs(b) ? a : b);

export function signSessionToken(user, { remember = true } = {}) {
  const env = getEnv();
  // sv: the account's session version. A password reset raises it, so every older token stops working.
  return jwt.sign({ sub: String(user._id ?? user.id), role: user.role, sv: user.sessionVersion ?? 0 }, env.JWT_SECRET, {
    algorithm: 'HS256',
    expiresIn: remember ? env.JWT_EXPIRES_IN : shorter(SHORT_SESSION, env.JWT_EXPIRES_IN),
  });
}

/** Returns the payload, or null when the token is missing, expired or forged. */
export function verifySessionToken(token) {
  if (!token) return null;
  try {
    return jwt.verify(token, getEnv().JWT_SECRET, { algorithms: ['HS256'] });
  } catch {
    return null;
  }
}

/** httpOnly + SameSite=Lax; Secure in production. JavaScript can never read it. */
export function sessionCookieOptions() {
  const env = getEnv();
  return {
    httpOnly: true,
    secure: env.isProduction,
    sameSite: 'lax',
    domain: env.COOKIE_DOMAIN,
    path: '/',
    maxAge: durationToMs(env.JWT_EXPIRES_IN),
  };
}

/**
 * remember (the default): a persistent cookie for JWT_EXPIRES_IN. remember: false ("Remember me"
 * unticked): a browser-session cookie (no Max-Age) holding a token that expires within 12 h.
 */
export function setSessionCookie(res, user, { remember = true } = {}) {
  const { maxAge, ...opts } = sessionCookieOptions();
  res.cookie(SESSION_COOKIE, signSessionToken(user, { remember }), remember ? { ...opts, maxAge } : opts);
}

export function clearSessionCookie(res) {
  const { maxAge: _maxAge, ...opts } = sessionCookieOptions();
  res.clearCookie(SESSION_COOKIE, opts);
}
