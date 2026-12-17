import { Router } from 'express';
import { asyncHandler } from '../../common/utils/asyncHandler.js';
import { authenticateAllowUnverified } from '../../common/middleware/authenticate.js';
import { validate } from '../../common/middleware/validate.js';
import { createRateLimiter } from '../../common/middleware/rateLimit.js';
import { getEnv } from '../../config/env.js';
import {
  registerSchema,
  loginSchema,
  googleSchema,
  forgotPasswordSchema,
  tokenSchema,
  resetPasswordSchema,
} from './auth.validation.js';
import * as controller from './auth.controller.js';
import { SESSION_COOKIE } from '../../common/utils/jwt.js';
import { ok } from '../../common/utils/response.js';

function noStore(_req, res, next) {
  res.set('Cache-Control', 'no-store');
  next();
}

/** No session cookie sent: answer "nobody is signed in" instead of 401. */
function anonymousWithoutSession(req, res, next) {
  if (req.cookies?.[SESSION_COOKIE]) return next();
  return ok(res, null);
}

/** realLimits: use the production limits even under tests (for the rate-limit tests). */
export function buildAuthRoutes({ realLimits = false } = {}) {
  const router = Router();
  // Stricter limits on credential endpoints (spec security checklist). Password guessing is
  // limited per account and IP (10 failed sign-ins per 15 min; signing in correctly never
  // counts, so a person who signs in on several devices is not locked out); a whole network (campus Wi-Fi, one public IP)
  // gets 200 sign-ins, sign-ups and Google sign-ins per 15 min, so one busy hour on campus
  // never blocks everyone.
  const test = getEnv().isTest && !realLimits;
  const WINDOW = 15 * 60 * 1000;
  const perNetwork = createRateLimiter({ windowMs: WINDOW, limit: test ? 1000 : 200, by: 'ip' });
  const perAccount = createRateLimiter({
    windowMs: WINDOW,
    limit: test ? 1000 : 10,
    keyGenerator: (req) => `${req.ip}|${String(req.body?.email ?? '').trim().toLowerCase().slice(0, 254)}`,
    failuresOnly: true,
  });

  // Emails: at most 5 password-reset requests an hour per address (from anywhere) and 20 per
  // network, so nobody can flood an inbox; on top of the 60 s per-account cooldown in the service.
  const HOUR = 60 * 60 * 1000;
  const resetPerAddress = createRateLimiter({
    windowMs: HOUR,
    limit: test ? 1000 : 5,
    keyGenerator: (req) => `forgot|${String(req.body?.email ?? '').trim().toLowerCase().slice(0, 254)}`,
  });
  const resetPerNetwork = createRateLimiter({ windowMs: HOUR, limit: test ? 1000 : 20, by: 'ip' });
  const resendPerAccount = createRateLimiter({ windowMs: HOUR, limit: test ? 1000 : 6 }); // per session
  // Link checks: tokens are 256-bit random, so this only stops pointless hammering.
  const linkChecks = createRateLimiter({ windowMs: WINDOW, limit: test ? 1000 : 60, by: 'ip' });

  router.post('/register', perNetwork, validate({ body: registerSchema }), asyncHandler(controller.register));
  router.post('/login', perNetwork, perAccount, validate({ body: loginSchema }), asyncHandler(controller.login));
  router.post('/google', perNetwork, validate({ body: googleSchema }), asyncHandler(controller.google));
  // These three also work before the email is confirmed (the "check your inbox" screen).
  router.post('/logout', authenticateAllowUnverified, asyncHandler(controller.logout));
  // Ends every session of the account on every device (sessionVersion + 1).
  router.post('/logout-all', authenticateAllowUnverified, asyncHandler(controller.logoutAll));
  // "Who is signed in?" The app asks on every page, public ones (login, forgot password)
  // included. With no session cookie at all the honest answer is "nobody" (200, data: null),
  // not an error. A cookie that is there but forged, expired, revoked or blocked still goes
  // through authenticate and is refused (401/403), so the app learns the session has ended.
  // The answer depends on the caller's cookie, so it must never be cached.
  router.get('/me', noStore, anonymousWithoutSession, authenticateAllowUnverified, asyncHandler(controller.me));
  router.post('/resend-verification', authenticateAllowUnverified, resendPerAccount, asyncHandler(controller.resendVerification));
  // Links opened from an email: no session needed (the link may open on another device).
  router.post('/verify-email', linkChecks, validate({ body: tokenSchema }), asyncHandler(controller.verifyEmail));
  router.post('/forgot-password', resetPerNetwork, resetPerAddress, validate({ body: forgotPasswordSchema }), asyncHandler(controller.forgotPassword));
  router.post('/reset-password/check', linkChecks, validate({ body: tokenSchema }), asyncHandler(controller.checkResetLink));
  router.post('/reset-password', linkChecks, validate({ body: resetPasswordSchema }), asyncHandler(controller.resetPassword));
  return router;
}
