import * as eventsService from './events.service.js';
import { ok, created } from '../../common/utils/response.js';
import { publicRead } from '../../common/utils/readCache.js';
import * as auditService from '../moderation/audit.service.js';

const v = (req) => req.validated;

// Public
export async function list(req, res) {
  const { items, meta } = await publicRead(req, 'events', v(req).query, () => eventsService.listPublic(v(req).query));
  return ok(res, items, meta);
}
export async function detail(req, res) {
  return ok(res, await publicRead(req, 'event', v(req).params.slug, () => eventsService.getBySlug(v(req).params.slug, req.user), { anonymousOnly: true }));
}

// Submitters
export async function submit(req, res) {
  return created(res, await eventsService.submitEvent(req.user, v(req).body));
}
export async function mine(req, res) {
  return ok(res, await eventsService.listMine(req.user));
}
export async function getSubmission(req, res) {
  return ok(res, await eventsService.getSubmission(req.user, v(req).params.id));
}
export async function updateSubmission(req, res) {
  return ok(res, await eventsService.updateSubmission(req.user, v(req).params.id, v(req).body));
}
export async function resubmit(req, res) {
  return ok(res, await eventsService.resubmit(req.user, v(req).params.id));
}
export async function withdraw(req, res) {
  return ok(res, await eventsService.withdraw(req.user, v(req).params.id));
}
export async function addEvidence(req, res) {
  return created(res, await eventsService.addEvidence(req.user, v(req).params.id, v(req).body));
}
export async function removeEvidence(req, res) {
  return ok(res, await eventsService.removeEvidence(req.user, v(req).params.id, v(req).params.evidenceId));
}
export async function evidenceAccess(req, res) {
  // Short-lived signed links: never cache them anywhere.
  res.set('Cache-Control', 'no-store');
  return ok(res, await eventsService.evidenceAccess(req.user, v(req).params.id, v(req).params.evidenceId));
}

// Admin (event management)
export async function adminCreate(req, res) {
  const e = await eventsService.adminCreate(req.user, v(req).body);
  await auditService.logStaffChange(req.user, 'event', e, { created: true });
  return created(res, e);
}
export async function adminUpdate(req, res) {
  const e = await eventsService.adminUpdate(req.user, v(req).params.id, v(req).body);
  await auditService.logStaffChange(req.user, 'event', e, { body: v(req).body });
  return ok(res, e);
}
export async function adminRemove(req, res) {
  const before = await eventsService.getForAdmin(v(req).params.id);
  const e = await eventsService.adminRemove(req.user, v(req).params.id);
  await auditService.logStaffChange(req.user, 'event', { ...e, title: before.title }, { body: { status: 'archived' } });
  return ok(res, e);
}
