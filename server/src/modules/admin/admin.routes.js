import { Router } from 'express';
import { asyncHandler } from '../../common/utils/asyncHandler.js';
import { authenticate, requirePermission, requireStaff } from '../../common/middleware/authenticate.js';
import { validate } from '../../common/middleware/validate.js';
import { adminListUsersQuery, adminRemoveUserSchema, adminUpdateUserSchema, idParams } from '../users/users.validation.js';
import {
  adminListQuery as businessListQuery,
  verifySchema,
  rejectSchema,
  submissionsQuery,
  idParams as businessIdParams,
} from '../businesses/businesses.validation.js';
import {
  queueQuery as eventQueueQuery,
  adminListQuery as eventListQuery,
  approveSchema as eventApproveSchema,
  rejectSchema as eventRejectSchema,
  requestChangesSchema as eventChangesSchema,
  idParams as eventIdParams,
} from '../events/events.validation.js';
import { adminListQuery as newsListQuery, idParams as newsIdParams } from '../news/news.validation.js';
import { adminListQuery as reportListQuery, actionSchema as reportActionSchema, idParams as reportIdParams } from '../reports/reports.validation.js';
import { summaryQuery as analyticsSummaryQuery } from '../analytics/analytics.validation.js';
import {
  listQuery as moderationListQuery,
  itemParams as moderationItemParams,
  archiveSchema,
  restoreSchema,
  deleteSchema,
  auditQuery,
} from '../moderation/moderation.validation.js';
import { auditListQuery, createRoleSchema, overviewQuery, roleKeyParams, updateRoleSchema } from '../access/access.validation.js';
import * as controller from './admin.controller.js';
import { buildMarketplaceAdminRoutes } from '../marketplace/marketplace.routes.js';

/**
 * Everything under /admin needs a session and at least one staff permission;
 * then every route asks for its own permission (deny by default). Permissions
 * come from the user's role as stored on the server, never from the client.
 */
export function buildAdminRoutes() {
  const router = Router();
  router.use(authenticate, requireStaff);
  const need = (...p) => requirePermission(...p);

  // Dashboard
  router.get('/overview', need('dashboard.view'), validate({ query: overviewQuery }), asyncHandler(controller.overview));

  // Fetch News from Instagram (S News Tenali) and review the imported drafts.
  // Marketplace review queue: approve, reject, feature (suspend/restore/delete via /moderation).
  router.use('/marketplace', need('marketplace.manage'), buildMarketplaceAdminRoutes());

  // Users. Role and status changes are checked field by field in the service.
  router.get('/users', need('users.view'), validate({ query: adminListUsersQuery }), asyncHandler(controller.listUsers));
  router.get('/users/:id', need('users.view'), validate({ params: idParams }), asyncHandler(controller.userDetail));
  router.patch(
    '/users/:id',
    need('users.manage', 'users.assign_roles'),
    validate({ params: idParams, body: adminUpdateUserSchema }),
    asyncHandler(controller.updateUser),
  );
  router.delete('/users/:id', need('users.manage'), validate({ params: idParams, body: adminRemoveUserSchema }), asyncHandler(controller.removeUser));

  // Roles and permissions (RBAC)
  router.get('/permissions', need('users.view', 'users.assign_roles', 'roles.manage'), asyncHandler(controller.permissions));
  router.get('/roles', need('users.view', 'users.assign_roles', 'roles.manage'), asyncHandler(controller.listRoles));
  router.post('/roles', need('roles.manage'), validate({ body: createRoleSchema }), asyncHandler(controller.createRole));
  router.patch('/roles/:key', need('roles.manage'), validate({ params: roleKeyParams, body: updateRoleSchema }), asyncHandler(controller.updateRole));
  router.delete('/roles/:key', need('roles.manage'), validate({ params: roleKeyParams }), asyncHandler(controller.deleteRole));

  // Admin audit log (role, permission and account changes)
  router.get('/audit', need('audit.view'), validate({ query: auditListQuery }), asyncHandler(controller.adminAudit));

  router.get('/businesses', need('businesses.manage'), validate({ query: businessListQuery }), asyncHandler(controller.listBusinesses));
  router.patch(
    '/businesses/:id/verify',
    need('businesses.manage'),
    validate({ params: businessIdParams, body: verifySchema }),
    asyncHandler(controller.verifyBusiness),
  );

  // Business submission review (self-submitted listings)
  router.get('/submissions', need('businesses.manage'), validate({ query: submissionsQuery }), asyncHandler(controller.listSubmissions));
  router.get('/submissions/:id', need('businesses.manage'), validate({ params: businessIdParams }), asyncHandler(controller.getSubmission));
  router.post('/submissions/:id/approve', need('businesses.manage'), validate({ params: businessIdParams }), asyncHandler(controller.approveSubmission));
  router.post(
    '/submissions/:id/reject',
    need('businesses.manage'),
    validate({ params: businessIdParams, body: rejectSchema }),
    asyncHandler(controller.rejectSubmission),
  );

  // Events: moderation queue for community submissions + management list
  router.get('/event-submissions', need('events.manage'), validate({ query: eventQueueQuery }), asyncHandler(controller.eventQueue));
  router.get('/event-submissions/:id', need('events.manage'), validate({ params: eventIdParams }), asyncHandler(controller.eventForReview));
  router.post(
    '/event-submissions/:id/approve',
    need('events.manage'),
    validate({ params: eventIdParams, body: eventApproveSchema }),
    asyncHandler(controller.approveEvent),
  );
  router.post(
    '/event-submissions/:id/reject',
    need('events.manage'),
    validate({ params: eventIdParams, body: eventRejectSchema }),
    asyncHandler(controller.rejectEvent),
  );
  router.post(
    '/event-submissions/:id/request-changes',
    need('events.manage'),
    validate({ params: eventIdParams, body: eventChangesSchema }),
    asyncHandler(controller.requestEventChanges),
  );
  router.get('/events', need('events.manage'), validate({ query: eventListQuery }), asyncHandler(controller.listEvents));

  // News management list and editing view (writes go through /news)
  router.get('/news', need('news.manage'), validate({ query: newsListQuery }), asyncHandler(controller.listNews));
  router.get('/news/:id', need('news.manage'), validate({ params: newsIdParams }), asyncHandler(controller.getNews));

  // Reports queue (FR-ADM-1) and activity summary (FR-ADM-2). Screens come with Step 10.
  router.get('/reports', need('reports.manage'), validate({ query: reportListQuery }), asyncHandler(controller.listReports));
  router.patch('/reports/:id', need('reports.manage'), validate({ params: reportIdParams, body: reportActionSchema }), asyncHandler(controller.actOnReport));
  router.get('/analytics/summary', need('analytics.view'), validate({ query: analyticsSummaryQuery }), asyncHandler(controller.analyticsSummary));

  // Content moderation (every kind of user content): archive, restore, delete permanently, audit log.
  // Needs moderation.manage: the role comes from the database on every request, never from the client.
  router.get('/moderation', need('moderation.manage'), validate({ query: moderationListQuery }), asyncHandler(controller.listModeration));
  router.get('/moderation/audit', need('moderation.manage'), validate({ query: auditQuery }), asyncHandler(controller.moderationAudit));
  router.get('/moderation/:type/:id', need('moderation.manage'), validate({ params: moderationItemParams }), asyncHandler(controller.getModeration));
  router.post(
    '/moderation/:type/:id/archive',
    need('moderation.manage'),
    validate({ params: moderationItemParams, body: archiveSchema }),
    asyncHandler(controller.archiveContent),
  );
  router.post(
    '/moderation/:type/:id/restore',
    need('moderation.manage'),
    validate({ params: moderationItemParams, body: restoreSchema }),
    asyncHandler(controller.restoreContent),
  );
  router.delete('/moderation/:type/:id', need('moderation.manage'), validate({ params: moderationItemParams, body: deleteSchema }), asyncHandler(controller.deleteContent));
  return router;
}
