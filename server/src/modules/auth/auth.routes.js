import { Router } from 'express';
import { asyncHandler } from '../../common/utils/asyncHandler.js';
import { authenticate } from '../../common/middleware/authenticate.js';
import { validate } from '../../common/middleware/validate.js';
import { createRateLimiter } from '../../common/middleware/rateLimit.js';
import { getEnv } from '../../config/env.js';
import { registerSchema, loginSchema, googleSchema } from './auth.validation.js';
import * as controller from './auth.controller.js';

export function buildAuthRoutes() {
  const router = Router();
  // Stricter limits on credential endpoints (spec security checklist). Password guessing is
  // limited per account and IP (10 failed sign-ins per 15 min; signing in correctly never
  // counts, so a person who signs in on several devices is not locked out); a whole network (campus Wi-Fi, one public IP)
  // gets 200 sign-ins, sign-ups and Google sign-ins per 15 min, so one busy hour on campus
  // never blocks everyone.
  const test = getEnv().isTest;
  const WINDOW = 15 * 60 * 1000;
  const perNetwork = createRateLimiter({ windowMs: WINDOW, limit: test ? 1000 : 200, by: 'ip' });
  const perAccount = createRateLimiter({
    windowMs: WINDOW,
    limit: test ? 1000 : 10,
    keyGenerator: (req) => `${req.ip}|${String(req.body?.email ?? '').trim().toLowerCase().slice(0, 254)}`,
    failuresOnly: true,
  });

  router.post('/register', perNetwork, validate({ body: registerSchema }), asyncHandler(controller.register));
  router.post('/login', perNetwork, perAccount, validate({ body: loginSchema }), asyncHandler(controller.login));
  router.post('/google', perNetwork, validate({ body: googleSchema }), asyncHandler(controller.google));
  router.post('/logout', authenticate, asyncHandler(controller.logout));
  router.get('/me', authenticate, asyncHandler(controller.me));
  return router;
}
