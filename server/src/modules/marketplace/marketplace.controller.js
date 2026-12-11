import * as service from './marketplace.service.js';
import * as submissionsService from './marketplace.submissions.js';
import { ok, created } from '../../common/utils/response.js';
import { publicRead } from '../../common/utils/readCache.js';

const v = (req) => req.validated;

export const categories = (_req, res) => ok(res, service.categoriesPayload());

export async function home(req, res) {
  const area = typeof req.query.area === 'string' ? req.query.area.trim().slice(0, 80) : '';
  // Category keys the person viewed on this device (for "Recommended for you"); unknown keys are ignored.
  const categories = typeof req.query.categories === 'string' ? [...new Set(req.query.categories.split(',').map((k) => k.trim()).filter((k) => /^[a-z]{2,20}$/.test(k)))].slice(0, 5).sort() : [];
  return ok(res, await publicRead(req, 'market:home', `${area}|${categories.join(',')}`, () => service.home({ area: area || undefined, categories })));
}

export async function housing(req, res) {
  return ok(res, await publicRead(req, 'market:housing', '', () => service.housingHome()));
}

/** Home's "Recently Listed" row: the newest live ads, small cards only. */
export async function recent(req, res) {
  return ok(res, await publicRead(req, 'market:recent', '', () => service.recentHome()));
}

export async function list(req, res) {
  const { items, meta } = await publicRead(req, 'market:list', v(req).query, () => service.listPublic(v(req).query));
  return ok(res, items, meta);
}

export async function suggest(req, res) {
  return ok(res, await publicRead(req, 'market:suggest', v(req).query.q, () => service.suggest(v(req).query.q)));
}

export async function detail(req, res) {
  const { id } = v(req).params;
  const data = await publicRead(req, 'market:listing', id, () => service.getListing(id, req.user), { anonymousOnly: true });
  service.recordView(id, req.user); // not awaited
  return ok(res, data);
}

/** My Submissions: never cached (personal), ownership from the session. */
export async function submissions(req, res) {
  const { items, meta } = await submissionsService.listSubmissions(req.user, v(req).query);
  return ok(res, items, meta);
}
export const submission = async (req, res) => ok(res, await submissionsService.getSubmission(req.user, v(req).params.id));
export const contact = async (req, res) => ok(res, await service.revealContact(req.user, v(req).params.id));
export const mine = async (req, res) => ok(res, await service.listMine(req.user));
export const create = async (req, res) => created(res, await service.create(req.user, v(req).body));
export const update = async (req, res) => ok(res, await service.update(req.user, v(req).params.id, v(req).body));
export const setStatus = async (req, res) => ok(res, await service.setStatus(req.user, v(req).params.id, v(req).body));
export const remove = async (req, res) => ok(res, await service.remove(req.user, v(req).params.id));

/* admin */
export async function adminList(req, res) {
  const { items, meta } = await service.adminList(v(req).query);
  return ok(res, items, meta);
}
export const adminCounts = async (_req, res) => ok(res, await service.adminCounts());
export const approve = async (req, res) => ok(res, await service.approve(req.user, v(req).params.id));
export const reject = async (req, res) => ok(res, await service.reject(req.user, v(req).params.id, v(req).body.reason));
export const requestChanges = async (req, res) => ok(res, await service.requestChanges(req.user, v(req).params.id, v(req).body.note));
export const feature = async (req, res) => ok(res, await service.setFeatured(req.user, v(req).params.id, v(req).body.featured));
export const adminUpdate = async (req, res) => ok(res, await service.adminUpdate(req.user, v(req).params.id, v(req).body));
