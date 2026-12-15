// Registers the Mongoose timing plugin before any model is compiled (see requestContext.js).
import './common/utils/requestContext.js';
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import mongoSanitize from 'express-mongo-sanitize';
import { API_PREFIX, BODY_LIMIT } from './config/constants.js';
import {
  requestId,
  httpLogger,
  createGlobalLimiters,
  serverTiming,
  originCheck,
  notFound,
  errorHandler,
} from './common/middleware/index.js';
import { buildRoutes } from './routes.js';
import { SESSION_COOKIE, verifySessionToken } from './common/utils/jwt.js';

/**
 * Build the Express app. No listening and no DB connection here, so tests can
 * import it directly.
 */
export function createApp({ env, logger }) {
  const app = express();
  app.disable('x-powered-by');
  if (env.TRUST_PROXY) app.set('trust proxy', env.TRUST_PROXY);

  const allowedOrigins = env.CLIENT_ORIGINS;

  app.use(serverTiming);
  app.use(requestId);
  app.use(httpLogger(logger));
  app.use(helmet());
  app.use(
    cors({
      origin: (origin, cb) => cb(null, !origin || allowedOrigins.includes(origin)),
      credentials: true,
    }),
  );
  app.use(express.json({ limit: BODY_LIMIT }));
  app.use(cookieParser());
  app.use(mongoSanitize());
  // Per session (or anonymous IP) 600 per 15 min; a whole network (campus Wi-Fi) up to 6000.
  // Campus Transport polling (live buses while the screen is open) from a genuinely signed-in
  // session is left out of the network ceiling, so a campus full of students watching buses on one
  // Wi-Fi address cannot lock that network out of the app. It still counts per session, and the
  // transport routes have their own per-session limit.
  const skipPerIp = (req) =>
    req.method === 'GET' && req.path.startsWith(`${API_PREFIX}/transport/`) && Boolean(verifySessionToken(req.cookies?.[SESSION_COOKIE])?.sub);
  app.use(createGlobalLimiters({ windowMs: 15 * 60 * 1000, perClient: 600, perIp: 6000, skipPerIp }));
  app.use(originCheck(allowedOrigins));

  app.use(API_PREFIX, buildRoutes());

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
