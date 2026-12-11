import * as categoriesService from './categories.service.js';
import { ok, created } from '../../common/utils/response.js';
import { publicRead } from '../../common/utils/readCache.js';
import * as auditService from '../moderation/audit.service.js';

export async function list(req, res) {
  return ok(res, await publicRead(req, 'categories', req.validated.query, () => categoriesService.listCategories(req.validated.query, req.user), { anonymousOnly: Boolean(req.validated.query.includeInactive) }));
}

export async function create(req, res) {
  const c = await categoriesService.createCategory(req.validated.body);
  await auditService.record({ admin: req.user, contentType: 'category', contentId: c.id, action: 'create', title: c.name?.en });
  return created(res, c);
}

export async function update(req, res) {
  const c = await categoriesService.updateCategory(req.validated.params.id, req.validated.body);
  await auditService.record({ admin: req.user, contentType: 'category', contentId: c.id, action: 'edit', title: c.name?.en });
  return ok(res, c);
}
