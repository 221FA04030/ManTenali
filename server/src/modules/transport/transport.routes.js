import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../../common/utils/asyncHandler.js';
import { validate } from '../../common/middleware/validate.js';
import { createRateLimiter } from '../../common/middleware/rateLimit.js';
import { authenticate } from '../../common/middleware/authenticate.js';
import { ok } from '../../common/utils/response.js';
import { getEnv } from '../../config/env.js';
import { getLive, getNetwork, getTrip } from './transport.service.js';
import { issueWimbTicket } from './transport.sso.js';

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'must be an id').transform((v) => v.toLowerCase());

/**
 * /api/v1/transport - Campus Transport (live college buses) for signed-in
 * students, read from the existing Where Is My Bus API (transport.service.js).
 * Read-only: drivers keep sharing GPS through Where Is My Bus itself, so no
 * driver or admin action of that service is reachable from here.
 */
export function buildTransportRoutes() {
  const router = Router();
  // Each person polls while the screen is open (about every 10 s); this budget is per session,
  // so a whole campus on one Wi-Fi address does not share it (see app.js: per-IP limit skip).
  const limiter = createRateLimiter({ windowMs: 60 * 1000, limit: getEnv().isTest ? 10_000 : 30 });
  router.use(authenticate, limiter);
  router.get('/network', asyncHandler(async (_req, res) => ok(res, await getNetwork())));
  router.get(
    '/live',
    validate({ query: z.strictObject({ routeId: objectId.optional() }) }),
    asyncHandler(async (req, res) => ok(res, await getLive(req.validated.query))),
  );
  router.get(
    '/trips/:tripId',
    validate({ params: z.strictObject({ tripId: objectId }) }),
    asyncHandler(async (req, res) => ok(res, await getTrip(req.validated.params.tripId))),
  );
  // A one-minute, single-use ticket for Where Is My Bus single sign-on (transport.sso.js): the
  // Where Is My Bus page hands it to the framed app, whose backend exchanges it for a passenger
  // session. POST, so the origin check applies; never cached.
  router.post('/wimb-ticket', (_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  }, (req, res) => ok(res, issueWimbTicket(req.user)));
  return router;
}
