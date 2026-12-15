import { createHash } from 'node:crypto';
import rateLimit from 'express-rate-limit';
import { ERROR_CODES } from '../errors/index.js';
import { errorBody } from '../utils/response.js';
import { SESSION_COOKIE } from '../utils/jwt.js';

/**
 * Rate limiter factory that replies with the standard error envelope. By default it counts per
 * person (the signed-in session, else the IP: see clientKey); `by: 'ip'` counts a whole network,
 * and `keyGenerator` sets any other key. `failuresOnly` counts only requests that fail
 * (status 400 and up), e.g. wrong passwords.
 */
export function createRateLimiter({ windowMs = 15 * 60 * 1000, limit = 300, by = 'client', keyGenerator, failuresOnly = false, skip } = {}) {
  return rateLimit({
    windowMs,
    limit,
    ...(skip ? { skip } : {}),
    skipSuccessfulRequests: failuresOnly,
    // express-rate-limit's own key is the IP address.
    ...(keyGenerator ? { keyGenerator } : by === 'ip' ? {} : { keyGenerator: clientKey }),
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (_req, res) => {
      res.status(429).json(errorBody('RATE_LIMITED', ERROR_CODES.RATE_LIMITED.message));
    },
  });
}

/**
 * Who a request counts against: the signed-in session (a hash of its cookie, never the token
 * itself) or, without one, the IP address. Students on one campus Wi-Fi share a public IP, so
 * counting every request by IP alone let a few busy people lock out everyone on that network.
 */
export function clientKey(req) {
  const token = req.cookies?.[SESSION_COOKIE];
  if (token) return `s:${createHash('sha256').update(token).digest('hex').slice(0, 32)}`;
  return `ip:${req.ip}`;
}

/**
 * The API-wide limits (after cookie parsing): `perClient` requests per window for each session
 * (or each anonymous IP), and a much higher `perIp` ceiling for a whole network, which also
 * caps anyone sending made-up cookies to get fresh budgets. `skipPerIp(req)` leaves a request out
 * of the network ceiling only (it still counts per session).
 */
export function createGlobalLimiters({ windowMs = 15 * 60 * 1000, perClient = 600, perIp = 6000, skipPerIp } = {}) {
  return [createRateLimiter({ windowMs, limit: perIp, by: 'ip', skip: skipPerIp }), createRateLimiter({ windowMs, limit: perClient })];
}
