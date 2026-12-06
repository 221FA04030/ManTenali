/**
 * Make one EXISTING account Super Admin: `npm run make:super-admin -- <email>`
 *
 * The only way to create the first Super Admin (no HTTP route can). It never
 * creates accounts or touches passwords; it only sets that account's role to
 * super_admin (and active). With NODE_ENV=production it refuses unless the
 * operator passes --confirm-production. The database address is never printed.
 */
import mongoose from 'mongoose';
import { z } from 'zod';
import { loadEnv } from '../config/env.js';
import { redactUri } from '../config/db.js';
import { promoteToSuperAdmin } from '../modules/users/users.service.js';

const out = (msg) => process.stdout.write(`${msg}\n`);
const fail = (msg) => {
  process.stderr.write(`make:super-admin - ${msg}\n`);
  process.exit(1);
};

async function main() {
  let env;
  try {
    env = loadEnv();
  } catch (err) {
    fail(err.message);
  }
  const email = process.argv.slice(2).find((a) => !a.startsWith('--'));
  if (!z.email().safeParse(email ?? '').success) fail('usage: npm run make:super-admin -- <email> [--confirm-production]');
  if (env.isProduction && !process.argv.includes('--confirm-production')) {
    fail('NODE_ENV=production. Re-run with --confirm-production if you really intend to change a production account.');
  }
  try {
    await mongoose.connect(env.MONGODB_URI, { serverSelectionTimeoutMS: 10_000 });
  } catch (err) {
    fail(`database connection failed (${redactUri(err?.message)})`);
  }
  const user = await promoteToSuperAdmin(email);
  await mongoose.disconnect();
  if (!user) fail(`no account with email ${email}. The person must sign up first.`);
  out(`super admin ready: ${user.email} (role: ${user.role})`);
}

main().catch(async (err) => {
  process.stderr.write(`make:super-admin failed: ${redactUri(err?.message)}\n`);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
