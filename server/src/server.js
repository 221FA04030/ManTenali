import { loadEnv, EnvValidationError } from './config/env.js';
import { connectDb, disconnectDb, redactUri } from './config/db.js';
import { createLogger } from './common/utils/logger.js';
import { createApp } from './app.js';
import { missingCloudinaryVars } from './common/integrations/cloudinary.js';
import { checkEmailSetup } from './common/integrations/email.js';
import { initErrorReporting } from './common/integrations/sentry.js';
import { cachedRead } from './common/utils/readCache.js';
import { warmCategoryCache, listCategories } from './modules/categories/categories.service.js';
import { getFeed } from './modules/home/home.service.js';
import { wakeTransport } from './modules/transport/transport.service.js';
import { warmDummyHash } from './modules/auth/auth.service.js';

/**
 * After a start, load what the first visitors need (the category list and the
 * public Home feed) so they don't wait for the database. Best effort: a failure
 * only means the first request loads it instead.
 */
async function warmUp(logger) {
  const started = Date.now();
  try {
    await warmCategoryCache();
    await cachedRead('home:{}', () => getFeed({}));
    await cachedRead('categories:{"type":"business"}', () => listCategories({ type: 'business' }));
    logger.info({ ms: Date.now() - started }, 'warm-up done');
  } catch (err) {
    logger.warn({ errName: err?.name }, 'warm-up skipped');
  }
}

/**
 * Campus Transport: say plainly in the log whether the Where Is My Bus API is
 * configured and answering (students otherwise only see "not available"), and
 * start waking it if its host has put it to sleep. Never logs the address.
 */
async function checkTransport(logger) {
  const r = await wakeTransport();
  if (!r.configured) logger.warn('Campus Transport disabled: TRANSPORT_API_URL is not set (students see "not set up yet")');
  else if (r.ok) logger.info({ buses: r.buses }, 'Campus Transport: bus API answered');
  else logger.warn({ reason: r.reason, upstream: r.upstream }, 'Campus Transport: bus API not answering yet');
}

async function main() {
  let env;
  try {
    env = loadEnv();
  } catch (err) {
    if (err instanceof EnvValidationError) {
      // Only variable names are printed, never values.
      const where = process.env.NODE_ENV === 'production'
        ? "Fix these in the host's environment settings (Render: the service > Environment), then deploy again."
        : 'Copy server/.env.example to server/.env and fill it in.';
      process.stderr.write(`${err.message}\n${where}\n`);
      process.exit(1);
    }
    throw err;
  }

  const logger = createLogger({
    level: env.LOG_LEVEL ?? (env.isProduction ? 'info' : 'debug'),
    pretty: !env.isProduction,
  });

  await initErrorReporting(env, logger);

  // Make a missing image-upload configuration obvious at startup (names only, never values).
  const missingMedia = missingCloudinaryVars(env);
  if (missingMedia.length) {
    logger.warn(
      { missing: missingMedia },
      'image uploads disabled: set these in server/.env and restart (POST /media/sign returns 503 until then)',
    );
  }

  try {
    await connectDb(env.MONGODB_URI, logger);
  } catch (err) {
    logger.fatal({ errName: err?.name, reason: redactUri(err?.message) }, 'database connection failed');
    process.exit(1);
  }

  const app = createApp({ env, logger });
  const server = app.listen(env.PORT, () => {
    logger.info(`API listening on port ${env.PORT}`);
    warmUp(logger);
    // The throwaway hash unknown-email sign-ins compare against (bcrypt runs off the main thread).
    warmDummyHash().catch(() => {});
    checkTransport(logger);
    checkEmailSetup(logger, env);
  });

  const shutdown = async (signal) => {
    logger.info(`${signal} received, shutting down`);
    server.close(async () => {
      await disconnectDb();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main();
