import * as businessesService from './businesses.service.js';
import { ok, created } from '../../common/utils/response.js';
import { publicRead } from '../../common/utils/readCache.js';
import { can } from '../access/access.service.js';
import * as auditService from '../moderation/audit.service.js';

/** GET /businesses/food-types: listings per Food & Drinks type. */
export async function foodTypes(req, res) {
  return ok(res, await publicRead(req, 'businesses:food-types', '', () => businessesService.foodTypeCounts()));
}

export async function list(req, res) {
  const { items, meta } = await publicRead(req, 'businesses', req.validated.query, () => businessesService.listPublic(req.validated.query));
  return ok(res, items, meta);
}

export async function detail(req, res) {
  return ok(res, await publicRead(req, 'business', req.validated.params.slug, () => businessesService.getBySlug(req.validated.params.slug, req.user), { anonymousOnly: true }));
}

export async function mine(req, res) {
  return ok(res, await businessesService.listMine(req.user));
}

export async function create(req, res) {
  const b = await businessesService.createBusiness(req.user, req.validated.body);
  await auditService.logStaffChange(req.user, 'business', b, { created: true });
  return created(res, b);
}

export async function update(req, res) {
  const b = await businessesService.updateBusiness(req.user, req.validated.params.id, req.validated.body);
  // Staff changes (hide, publish, edits) go to the activity log; an owner editing their own listing does not.
  if (can(req.user, 'businesses.manage')) await auditService.logStaffChange(req.user, 'business', b, { body: req.validated.body });
  return ok(res, b);
}

export async function archive(req, res) {
  const b = await businessesService.archiveBusiness(req.validated.params.id);
  await auditService.logStaffChange(req.user, 'business', b, { body: { status: 'archived' } });
  return ok(res, b);
}

export async function getMine(req, res) {
  return ok(res, await businessesService.getMine(req.user, req.validated.params.id));
}

export async function submit(req, res) {
  // A repeated request (same submissionKey) returns the saved listing with 200, not a second 201.
  const { business, created: isNew } = await businessesService.submitBusiness(req.user, req.validated.body);
  return isNew ? created(res, business) : ok(res, business);
}

export async function submitForReview(req, res) {
  return ok(res, await businessesService.submitForReview(req.user, req.validated.params.id));
}
