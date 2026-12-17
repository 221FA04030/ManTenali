import { z } from 'zod';

/**
 * Environment validation (fail fast).
 * Values are NEVER included in error messages - only variable names - so a
 * malformed secret (for example MONGODB_URI) can't leak into logs.
 */
const csv = (value) =>
  String(value ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).optional(),
  MONGODB_URI: z
    .string({ error: 'is required' })
    .regex(/^mongodb(\+srv)?:\/\/\S+$/, 'must be a mongodb:// or mongodb+srv:// URI'),
  CLIENT_ORIGIN: z
    .string({ error: 'is required' })
    .min(1, 'is required')
    .refine(
      (v) => csv(v).every((o) => /^https?:\/\/[^/\s]+$/.test(o)),
      'must be a comma-separated list of origins like http://localhost:5173',
    ),
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),

  // Step 1 - authentication
  JWT_SECRET: z
    .string({ error: 'is required' })
    .min(32, 'must be at least 32 characters (use a long random value)'),
  JWT_EXPIRES_IN: z
    .string()
    .regex(/^\d+[smhd]$/, 'must look like 7d, 12h or 30m')
    .default('7d'),
  COOKIE_DOMAIN: z.string().optional().transform((v) => v || undefined),
  GOOGLE_CLIENT_ID: z.string().optional().transform((v) => v || undefined),

  // Step 2 - media (optional: uploads are disabled until all three are set)
  CLOUDINARY_CLOUD_NAME: z
    .string()
    .optional()
    .transform((v) => v || undefined)
    .pipe(z.string().regex(/^[a-z0-9_-]+$/i, 'must be a Cloudinary cloud name').optional()),
  CLOUDINARY_API_KEY: z.string().optional().transform((v) => v || undefined),
  CLOUDINARY_API_SECRET: z.string().optional().transform((v) => v || undefined),

  // Email (verification, password reset). Sent with Resend when RESEND_API_KEY is set, otherwise
  // over SMTP (any provider: Brevo, Amazon SES, Mailgun...). One of the two is required in production.
  APP_URL: z.string().optional().transform((v) => v || undefined)
    .pipe(z.url({ protocol: /^https?$/, message: 'must be the app address, like https://app.example.in' }).optional()),
  // Another name for APP_URL (the web app links in emails point to); APP_URL wins when both are set.
  CLIENT_URL: z.string().optional().transform((v) => v?.replace(/\/+$/, '') || undefined)
    .pipe(z.url({ protocol: /^https?$/, message: 'must be the app address, like https://app.example.in' }).optional()),
  // Brevo (https://www.brevo.com): needs no domain, only one confirmed sender address (EMAIL_FROM),
  // and sends over HTTPS, which hosts that block SMTP (Render's free plan) allow. Used first when set.
  // A secret, like RESEND_API_KEY.
  BREVO_API_KEY: z.string().optional().transform((v) => v?.trim() || undefined)
    .pipe(z.string().regex(/^xkeysib-[A-Za-z0-9-]+$/, 'must be a Brevo API key (starts with xkeysib-)').optional()),
  // A secret: lives only in the host's environment settings, never in the repository or the browser.
  RESEND_API_KEY: z.string().optional().transform((v) => v?.trim() || undefined)
    .pipe(z.string().regex(/^re_[A-Za-z0-9_]+$/, 'must be a Resend API key (starts with re_)').optional()),
  SMTP_HOST: z.string().optional().transform((v) => v || undefined),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
  // true for port 465 (TLS from the start); false for 587 (STARTTLS, which is then required).
  SMTP_SECURE: z
    .enum(['true', 'false', ''])
    .optional()
    .transform((v) => v === 'true'),
  SMTP_USER: z.string().optional().transform((v) => v || undefined),
  SMTP_PASS: z.string().optional().transform((v) => v || undefined),
  EMAIL_FROM: z.string().optional().transform((v) => v || undefined)
    .pipe(z.string().regex(/^[^\r\n<>]*<?[^\s@<>]+@[^\s@<>]+>?$/, 'must look like "ManaVignan <no-reply@example.in>"').optional()),
  // Another name for EMAIL_FROM (EMAIL_FROM wins when both are set).
  RESEND_FROM_EMAIL: z.string().optional().transform((v) => v || undefined)
    .pipe(z.string().regex(/^[^\r\n<>]*<?[^\s@<>]+@[^\s@<>]+>?$/, 'must look like "ManaVignan <no-reply@example.in>"').optional()),
  // Local development only: write each email as a file here instead of sending it.
  EMAIL_OUTBOX_DIR: z.string().optional().transform((v) => v || undefined),

  // Campus Transport (optional): the existing Where Is My Bus API this app reads live buses,
  // routes and stops from, including its /api prefix. Unset: Campus Transport says it is unavailable.
  TRANSPORT_API_URL: z
    .string()
    .optional()
    .transform((v) => v?.replace(/\/+$/, '') || undefined)
    .pipe(z.url({ protocol: /^https?$/, message: 'must be the bus tracking API address, like https://bus-api.example.in/api' }).optional()),

  // Step 10 - monitoring (optional): errors are reported only when set
  SENTRY_DSN: z
    .string()
    .optional()
    .transform((v) => v || undefined)
    .pipe(z.url({ protocol: /^https$/, message: 'must be an https:// Sentry DSN' }).optional()),
});

/**
 * Production-only rules (Step 10): the app and API run over HTTPS, so every
 * allowed origin must be https, and the cookie domain must be a real domain.
 */
function productionProblems(env) {
  if (env.NODE_ENV !== 'production') return [];
  const problems = [];
  if (csv(env.CLIENT_ORIGIN).some((o) => !o.startsWith('https://'))) problems.push('CLIENT_ORIGIN must use https:// origins in production');
  if (env.COOKIE_DOMAIN && !/^\.?[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(env.COOKIE_DOMAIN)) {
    problems.push('COOKIE_DOMAIN must be a domain like .example.in');
  }
  if (/^mongodb:\/\/(localhost|127\.0\.0\.1)/.test(env.MONGODB_URI)) problems.push('MONGODB_URI must not point at a local database in production');
  // Sign-up and password reset depend on email: refuse to start without it rather than lock people out.
  if (!(env.APP_URL ?? env.CLIENT_URL)?.startsWith('https://')) {
    problems.push('APP_URL (or CLIENT_URL) must be the https:// address of the app in production');
  }
  if (!env.BREVO_API_KEY && !env.RESEND_API_KEY && !env.SMTP_HOST) {
    problems.push('BREVO_API_KEY, RESEND_API_KEY or SMTP_HOST is required in production (verification and password reset emails)');
  }
  if (!env.EMAIL_FROM && !env.RESEND_FROM_EMAIL) {
    problems.push('EMAIL_FROM (or RESEND_FROM_EMAIL) is required in production (the sender of account emails)');
  }
  if (env.TRANSPORT_API_URL && !env.TRANSPORT_API_URL.startsWith('https://')) problems.push('TRANSPORT_API_URL must use https:// in production');
  if (env.EMAIL_OUTBOX_DIR) problems.push('EMAIL_OUTBOX_DIR is for local development only; remove it in production');
  return problems;
}

export class EnvValidationError extends Error {
  constructor(problems) {
    super(`Invalid environment configuration:\n${problems.map((p) => `  - ${p}`).join('\n')}`);
    this.name = 'EnvValidationError';
    this.problems = problems;
  }
}

/** Parse and validate a source object (defaults to process.env). */
export function loadEnv(source = process.env) {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    const problems = result.error.issues.map((i) => `${i.path.join('.') || 'env'} ${i.message}`);
    throw new EnvValidationError(problems);
  }
  const env = result.data;
  const production = productionProblems(env);
  if (production.length) throw new EnvValidationError(production);
  return Object.freeze({
    ...env,
    CLIENT_ORIGINS: csv(env.CLIENT_ORIGIN),
    // Links in emails point here: APP_URL, else CLIENT_URL, else the first allowed origin (local development).
    APP_BASE_URL: (env.APP_URL ?? env.CLIENT_URL ?? csv(env.CLIENT_ORIGIN)[0]).replace(/\/+$/, ''),
    // Who sends account emails: Resend when its key is set, else SMTP; none in development and tests.
    EMAIL_PROVIDER: env.BREVO_API_KEY ? 'brevo' : env.RESEND_API_KEY ? 'resend' : env.SMTP_HOST ? 'smtp' : null,
    // The sender of account emails: EMAIL_FROM, else RESEND_FROM_EMAIL.
    EMAIL_SENDER: env.EMAIL_FROM ?? env.RESEND_FROM_EMAIL,
    isProduction: env.NODE_ENV === 'production',
    isTest: env.NODE_ENV === 'test',
  });
}

let cached;
/** Lazily-loaded, cached environment for modules that need configuration. */
export function getEnv() {
  if (!cached) cached = loadEnv();
  return cached;
}

/** Test helper: forget the cached env so a changed process.env is re-read. */
export function resetEnvCache() {
  cached = undefined;
}
