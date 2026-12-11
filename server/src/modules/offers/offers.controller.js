import * as offersService from './offers.service.js';
import { ok, created } from '../../common/utils/response.js';
import { publicRead } from '../../common/utils/readCache.js';
import { can } from '../access/access.service.js';
import * as auditService from '../moderation/audit.service.js';

// Staff (offers.manage) changes go to the activity log; owners managing their own offers do not.
const staff = (req) => can(req.user, 'offers.manage');

export async function list(req, res) {
  const { items, meta } = await publicRead(req, 'offers', req.validated.query, () => offersService.listPublic(req.validated.query));
  return ok(res, items, meta);
}

export async function listForBusiness(req, res) {
  const { items, meta } = await publicRead(req, 'businessOffers', [req.validated.params.id, req.validated.query], () => offersService.listForBusiness(req.validated.params.id, req.validated.query));
  return ok(res, items, meta);
}

export async function detail(req, res) {
  return ok(res, await publicRead(req, 'offer', req.validated.params.id, () => offersService.getOffer(req.validated.params.id, req.user), { anonymousOnly: true }));
}

export async function manage(req, res) {
  return ok(res, await offersService.listForManagement(req.user, req.validated.query.businessId));
}

export async function create(req, res) {
  const o = await offersService.createOffer(req.user, req.validated.body);
  if (staff(req)) await auditService.logStaffChange(req.user, 'offer', o, { created: true });
  return created(res, o);
}

export async function update(req, res) {
  const o = await offersService.updateOffer(req.user, req.validated.params.id, req.validated.body);
  if (staff(req)) await auditService.logStaffChange(req.user, 'offer', o, { body: req.validated.body });
  return ok(res, o);
}

export async function hide(req, res) {
  const before = staff(req) ? await offersService.getOffer(req.validated.params.id, req.user) : null;
  const o = await offersService.hideOffer(req.user, req.validated.params.id);
  if (before) await auditService.record({ admin: req.user, contentType: 'offer', contentId: o.id, action: 'unpublish', title: before.title });
  return ok(res, o);
}
