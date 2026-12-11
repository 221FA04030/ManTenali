import { Router } from 'express';
import { asyncHandler } from '../../common/utils/asyncHandler.js';
import { authenticate, optionalAuthenticate, requirePermission } from '../../common/middleware/authenticate.js';
import { validate } from '../../common/middleware/validate.js';
import { createRateLimiter } from '../../common/middleware/rateLimit.js';
import { getEnv } from '../../config/env.js';
import {
  listQuery,
  suggestQuery,
  createSchema,
  updateSchema,
  statusSchema,
  idParams,
  adminListQuery,
  rejectSchema,
  requestChangesSchema,
  submissionsQuery,
  featureSchema,
  adminUpdateSchema,
} from './marketplace.validation.js';
import * as c from './marketplace.controller.js';

/** /api/v1/marketplace - public browsing; signed-in people post, edit, close and contact. */
export function buildMarketplaceRoutes() {
  const router = Router();
  const test = getEnv().isTest;
  const postLimiter = createRateLimiter({ windowMs: 60 * 60 * 1000, limit: test ? 10_000 : 30 });
  const contactLimiter = createRateLimiter({ windowMs: 60 * 60 * 1000, limit: test ? 10_000 : 40 });
  const searchLimiter = createRateLimiter({ windowMs: 60 * 1000, limit: test ? 10_000 : 90 });

  router.get('/categories', asyncHandler(c.categories));
  router.get('/home', asyncHandler(c.home));
  router.get('/housing', asyncHandler(c.housing)); // Home's Hostels & Rentals row
  router.get('/recent', asyncHandler(c.recent)); // Home's Recently Listed row
  router.get('/listings', searchLimiter, validate({ query: listQuery }), asyncHandler(c.list));
  router.get('/suggest', searchLimiter, validate({ query: suggestQuery }), asyncHandler(c.suggest));
  router.get('/mine', authenticate, asyncHandler(c.mine));
  // My Submissions (Profile): the signed-in person's own ads and their review status.
  router.get('/submissions', authenticate, validate({ query: submissionsQuery }), asyncHandler(c.submissions));
  router.get('/submissions/:id', authenticate, validate({ params: idParams }), asyncHandler(c.submission));
  router.post('/listings', authenticate, postLimiter, validate({ body: createSchema }), asyncHandler(c.create));
  router.get('/listings/:id', optionalAuthenticate, validate({ params: idParams }), asyncHandler(c.detail));
  router.patch('/listings/:id', authenticate, postLimiter, validate({ params: idParams, body: updateSchema }), asyncHandler(c.update));
  router.patch('/listings/:id/status', authenticate, validate({ params: idParams, body: statusSchema }), asyncHandler(c.setStatus));
  router.delete('/listings/:id', authenticate, validate({ params: idParams }), asyncHandler(c.remove));
  // POST so the number is never cached by browsers or proxies.
  router.post('/listings/:id/contact', authenticate, contactLimiter, validate({ params: idParams }), asyncHandler(c.contact));
  return router;
}

/** Mounted at /admin/marketplace inside the admin router (authenticated admins only). */
export function buildMarketplaceAdminRoutes() {
  const router = Router();
  router.use(authenticate, requirePermission('marketplace.manage')); // also enforced by the admin router
  router.get('/', validate({ query: adminListQuery }), asyncHandler(c.adminList));
  router.get('/counts', asyncHandler(c.adminCounts));
  router.post('/:id/approve', validate({ params: idParams }), asyncHandler(c.approve));
  router.post('/:id/reject', validate({ params: idParams, body: rejectSchema }), asyncHandler(c.reject));
  router.post('/:id/request-changes', validate({ params: idParams, body: requestChangesSchema }), asyncHandler(c.requestChanges));
  router.patch('/:id/feature', validate({ params: idParams, body: featureSchema }), asyncHandler(c.feature));
  router.patch('/:id', validate({ params: idParams, body: adminUpdateSchema }), asyncHandler(c.adminUpdate));
  return router;
}
