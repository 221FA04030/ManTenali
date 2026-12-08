import * as newsService from './news.service.js';
import { ok, created } from '../../common/utils/response.js';
import { publicRead } from '../../common/utils/readCache.js';
import * as auditService from '../moderation/audit.service.js';

const v = (req) => req.validated;

// Public
export async function list(req, res) {
  const { items, meta } = await publicRead(req, 'news', v(req).query, () => newsService.listPublic(v(req).query));
  return ok(res, items, meta);
}
export async function detail(req, res) {
  return ok(res, await publicRead(req, 'newsItem', v(req).params.slug, () => newsService.getBySlug(v(req).params.slug, req.user), { anonymousOnly: true }));
}

// Admin (FR-NEWS-3)
// Each admin write goes to the moderation history (who did what, to which item).
const log = (req, item, action) => auditService.record({ admin: req.user, contentType: 'news', contentId: item.id, action, title: item.title });

export async function create(req, res) {
  const item = await newsService.create(req.user, v(req).body);
  await log(req, item, item.status === 'published' ? 'publish' : 'create');
  return created(res, item);
}
export async function update(req, res) {
  const { status, ...rest } = v(req).body;
  const item = await newsService.update(req.user, v(req).params.id, v(req).body);
  if (Object.keys(rest).length) await log(req, item, 'edit');
  if (status === 'published') await log(req, item, 'publish');
  else if (status) await log(req, item, 'unpublish');
  return ok(res, item);
}
export async function remove(req, res) {
  const before = await newsService.adminGet(v(req).params.id);
  const result = await newsService.remove(req.user, v(req).params.id);
  await log(req, before, 'archive');
  return ok(res, result);
}
