import * as searchService from './search.service.js';
import { ok } from '../../common/utils/response.js';
import { publicRead } from '../../common/utils/readCache.js';

export async function search(req, res) {
  const { data, meta } = await publicRead(req, 'search', req.validated.query, () => searchService.search(req.validated.query));
  return ok(res, data, meta);
}

export async function suggest(req, res) {
  return ok(res, await publicRead(req, 'suggest', req.validated.query.q, () => searchService.suggest(req.validated.query.q)));
}
