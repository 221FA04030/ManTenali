import * as homeService from './home.service.js';
import { ok } from '../../common/utils/response.js';
import { publicRead } from '../../common/utils/readCache.js';

export async function feed(req, res) {
  return ok(res, await publicRead(req, 'home', req.validated.query, () => homeService.getFeed(req.validated.query, new Date(), req.user ?? null), { anonymousOnly: true }));
}
