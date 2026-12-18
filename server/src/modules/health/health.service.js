import { pingDb } from '../../config/db.js';
import { getEmailStatus } from '../../common/integrations/email.js';
import { getEnv } from '../../config/env.js';

const startedAt = Date.now();

/** Liveness plus database connectivity. Never exposes connection details. */
export async function getHealth() {
  const dbUp = await pingDb();
  return {
    status: dbUp ? 'ok' : 'degraded',
    db: dbUp ? 'up' : 'down',
    uptimeS: Math.round((Date.now() - startedAt) / 1000),
    time: new Date().toISOString(),
    // Can this server send account email (password reset, verification)? Outcomes only.
    email: getEmailStatus(),
    // Is Where Is My Bus connected (TRANSPORT_API_URL set)? Yes or no only, never the address.
    transport: { configured: Boolean(getEnv().TRANSPORT_API_URL) },
  };
}
