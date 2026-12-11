import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../../common/utils/asyncHandler.js';
import { authenticate } from '../../common/middleware/authenticate.js';
import { validate } from '../../common/middleware/validate.js';
import { paginationFields } from '../../common/utils/pagination.js';
import { objectId } from '../../common/utils/validators.js';
import { ok } from '../../common/utils/response.js';
import * as service from './notifications.service.js';

const listQuery = z.strictObject({ page: paginationFields.page, limit: paginationFields.limit });
const idParams = z.strictObject({ id: objectId });

/** /api/v1/notifications - the signed-in person's own notifications only. */
export function buildNotificationsRoutes() {
  const router = Router();
  router.use(authenticate);
  router.get(
    '/',
    validate({ query: listQuery }),
    asyncHandler(async (req, res) => {
      const { items, meta } = await service.listMine(req.user, req.validated.query);
      return ok(res, items, meta);
    }),
  );
  router.get('/unread-count', asyncHandler(async (req, res) => ok(res, await service.unreadCount(req.user))));
  router.post('/read-all', asyncHandler(async (req, res) => ok(res, await service.markAllRead(req.user))));
  router.post('/:id/read', validate({ params: idParams }), asyncHandler(async (req, res) => ok(res, await service.markRead(req.user, req.validated.params.id))));
  return router;
}
