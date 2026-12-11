import * as usersService from '../users/users.service.js';
import * as businessesService from '../businesses/businesses.service.js';
import * as eventsService from '../events/events.service.js';
import * as newsService from '../news/news.service.js';
import * as reportsService from '../reports/reports.service.js';
import * as analyticsService from '../analytics/analytics.service.js';
import * as moderationService from '../moderation/moderation.service.js';
import * as accessService from '../access/access.service.js';
import * as overviewService from './overview.service.js';
import * as accountRemoval from './accountRemoval.service.js';
import { ok, created } from '../../common/utils/response.js';
import * as auditService from '../moderation/audit.service.js';

// Reviews, verification and approvals below go to the activity log (who did what, to which item).
const rec = (req, type, item, action) => auditService.record({ admin: req.user, contentType: type, contentId: item.id, action, title: item.name?.en ?? item.name ?? item.title });

/**
 * Admin HTTP handlers. Each one calls exactly one service function of the
 * owning module; the admin module itself holds no business rules.
 */
export async function listUsers(req, res) {
  const { items, meta } = await usersService.listUsers(req.validated.query);
  return ok(res, items, meta);
}

export async function updateUser(req, res) {
  const user = await usersService.adminUpdateUser(req.user, req.validated.params.id, req.validated.body);
  return ok(res, user);
}

export async function removeUser(req, res) {
  return ok(res, await accountRemoval.removeAccount(req.user, req.validated.params.id, req.validated.body?.reason));
}

export async function listBusinesses(req, res) {
  const { items, meta } = await businessesService.adminList(req.validated.query);
  return ok(res, items, meta);
}

export async function verifyBusiness(req, res) {
  const b = await businessesService.setVerified(req.validated.params.id, req.validated.body.isVerified);
  await rec(req, 'business', b, b.isVerified ? 'verify' : 'unverify');
  return ok(res, b);
}

export async function listSubmissions(req, res) {
  const { items, meta } = await businessesService.adminSubmissions(req.validated.query);
  return ok(res, items, meta);
}

export async function getSubmission(req, res) {
  return ok(res, await businessesService.adminGetSubmission(req.user, req.validated.params.id));
}

export async function approveSubmission(req, res) {
  const b = await businessesService.approveSubmission(req.user, req.validated.params.id);
  await rec(req, 'business', b, 'approve');
  return ok(res, b);
}

export async function rejectSubmission(req, res) {
  const b = await businessesService.rejectSubmission(req.user, req.validated.params.id, req.validated.body.reason);
  await auditService.record({ admin: req.user, contentType: 'business', contentId: b.id, action: 'reject', reason: req.validated.body.reason, title: b.name });
  return ok(res, b);
}

// Event moderation (community submissions) and event management lists
export async function eventQueue(req, res) {
  const { items, meta } = await eventsService.queue(req.validated.query);
  return ok(res, items, meta);
}

export async function eventForReview(req, res) {
  return ok(res, await eventsService.getForAdmin(req.validated.params.id));
}

export async function approveEvent(req, res) {
  const e = await eventsService.approve(req.user, req.validated.params.id, req.validated.body);
  await rec(req, 'event', e, 'approve');
  return ok(res, e);
}

export async function rejectEvent(req, res) {
  const e = await eventsService.reject(req.user, req.validated.params.id, req.validated.body.reason);
  await auditService.record({ admin: req.user, contentType: 'event', contentId: e.id, action: 'reject', reason: req.validated.body.reason, title: e.title });
  return ok(res, e);
}

export async function requestEventChanges(req, res) {
  const e = await eventsService.requestChanges(req.user, req.validated.params.id, req.validated.body.note);
  await auditService.record({ admin: req.user, contentType: 'event', contentId: e.id, action: 'request_changes', reason: req.validated.body.note, title: e.title });
  return ok(res, e);
}

export async function listEvents(req, res) {
  const { items, meta } = await eventsService.adminList(req.validated.query);
  return ok(res, items, meta);
}

// News management (FR-NEWS-3)
export async function listNews(req, res) {
  const { items, meta } = await newsService.adminList(req.validated.query);
  return ok(res, items, meta);
}

export async function getNews(req, res) {
  return ok(res, await newsService.adminGet(req.validated.params.id));
}

// Reports queue (FR-ADM-1) and activity summary (FR-ADM-2)
export async function listReports(req, res) {
  const { items, meta } = await reportsService.adminList(req.validated.query);
  return ok(res, items, meta);
}

export async function actOnReport(req, res) {
  return ok(res, await reportsService.act(req.user, req.validated.params.id, req.validated.body));
}

export async function analyticsSummary(req, res) {
  return ok(res, await analyticsService.summary(req.validated.query));
}

// Content moderation: archive, restore, delete permanently, audit log
export async function listModeration(req, res) {
  const { items, meta } = await moderationService.list(req.validated.query);
  return ok(res, items, meta);
}

export async function getModeration(req, res) {
  const { type, id } = req.validated.params;
  return ok(res, await moderationService.getOne(type, id));
}

export async function archiveContent(req, res) {
  const { type, id } = req.validated.params;
  return ok(res, await moderationService.archive(req.user, type, id, req.validated.body.reason));
}

export async function restoreContent(req, res) {
  const { type, id } = req.validated.params;
  return ok(res, await moderationService.restore(req.user, type, id));
}

export async function deleteContent(req, res) {
  const { type, id } = req.validated.params;
  return ok(res, await moderationService.remove(req.user, type, id, req.validated.body.reason));
}

export async function moderationAudit(req, res) {
  const { items, meta } = await moderationService.listAudit(req.validated.query);
  return ok(res, items, meta);
}

export async function overview(req, res) {
  return ok(res, await overviewService.overview(req.user, req.validated.query));
}

export async function userDetail(req, res) {
  return ok(res, await overviewService.userDetail(req.user, req.validated.params.id));
}

export async function permissions(_req, res) {
  return ok(res, accessService.permissionCatalogue());
}

export async function listRoles(_req, res) {
  return ok(res, await accessService.listRoles());
}

export async function createRole(req, res) {
  return created(res, await accessService.createRole(req.user, req.validated.body));
}

export async function updateRole(req, res) {
  return ok(res, await accessService.updateRole(req.user, req.validated.params.key, req.validated.body));
}

export async function deleteRole(req, res) {
  return ok(res, await accessService.deleteRole(req.user, req.validated.params.key));
}

export async function adminAudit(req, res) {
  const { items, meta } = await accessService.listAudit(req.validated.query);
  return ok(res, items, meta);
}
