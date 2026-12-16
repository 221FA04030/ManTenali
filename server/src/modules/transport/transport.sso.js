import { randomUUID } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { AppError } from '../../common/errors/index.js';
import { getEnv } from '../../config/env.js';

/**
 * Where Is My Bus single sign-on, Mana Vignan's half.
 *
 * Students are signed in here; Where Is My Bus is a separate service with its own users, so
 * the Mana Vignan session cookie is never shared with it. Instead, for the student signed in
 * on THIS request (req.user, from the server-checked session), this signs a ticket:
 *   HS256 with WIMB_SSO_SECRET, iss "mana-vignan", aud "where-is-my-bus", sub <user id>,
 *   jti <random>, valid 60 s, typ "wimb-sso", name <display name>
 * Where Is My Bus (POST /api/auth/sso/mana-vignan) verifies it, accepts each jti once, and
 * opens a PASSENGER session linked to this user id. No role, email or permission is sent:
 * the ticket can never make anyone a driver or an administrator there.
 */
export const WIMB_TICKET_TTL_S = 60;

export function issueWimbTicket(user) {
  const secret = getEnv().WIMB_SSO_SECRET;
  if (!secret) throw new AppError('SERVICE_UNAVAILABLE', 'Where Is My Bus sign-in is not set up yet.');
  const name = String(user.name ?? '').trim().slice(0, 120);
  const ticket = jwt.sign({ typ: 'wimb-sso', name }, secret, {
    algorithm: 'HS256',
    issuer: 'mana-vignan',
    audience: 'where-is-my-bus',
    subject: String(user.id),
    jwtid: randomUUID(),
    expiresIn: WIMB_TICKET_TTL_S,
  });
  return { ticket, expiresIn: WIMB_TICKET_TTL_S };
}
