import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import nodemailer from 'nodemailer';
import { getEnv } from '../../config/env.js';

/**
 * Sends email over SMTP (any provider: Brevo, Resend, Amazon SES, Mailgun...).
 * Replacing the provider touches only this file and the SMTP_* settings.
 *
 * Without SMTP_HOST (local development and tests) nothing is sent: in development
 * each message is written as a JSON file to EMAIL_OUTBOX_DIR when that is set, and
 * in tests it is kept in memory (sentInTests). Production refuses to start without
 * SMTP (config/env.js), so there is no silent fallback there.
 *
 * Message bodies carry one-time links: they are never logged.
 */

let transport;
let transportKey;
const sentInTests = [];

function getTransport(env) {
  const key = [env.SMTP_HOST, env.SMTP_PORT, env.SMTP_SECURE, env.SMTP_USER].join('|');
  if (!transport || transportKey !== key) {
    transport = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE,
      requireTLS: !env.SMTP_SECURE, // 587: refuse to send if the server will not upgrade to TLS
      auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
      disableFileAccess: true,
      disableUrlAccess: true,
    });
    transportKey = key;
  }
  return transport;
}

/** "a***@example.in": enough to tell messages apart in logs, not enough to identify anyone. */
export function maskEmail(address) {
  const [local = '', domain = ''] = String(address).split('@');
  return `${local.slice(0, 1)}***@${domain}`;
}

export function isEmailConfigured() {
  return Boolean(getEnv().SMTP_HOST);
}

/**
 * Send one message. Resolves to { delivered: true } or { delivered: false, reason };
 * never throws, so a mail outage cannot break sign-up or reveal anything to the caller.
 */
export async function sendEmail({ to, subject, html, text, kind }, log) {
  const env = getEnv();
  const meta = { kind, to: maskEmail(to) };
  try {
    if (env.SMTP_HOST) {
      const info = await getTransport(env).sendMail({ from: env.EMAIL_FROM, to, subject, html, text });
      log?.info?.({ ...meta, messageId: info.messageId }, 'email sent');
      return { delivered: true };
    }
    if (env.isTest) {
      sentInTests.push({ to, subject, html, text, kind, at: new Date() });
      return { delivered: true };
    }
    if (env.EMAIL_OUTBOX_DIR && !env.isProduction) {
      const dir = path.resolve(env.EMAIL_OUTBOX_DIR);
      await mkdir(dir, { recursive: true });
      const file = path.join(dir, `${Date.now()}-${kind}-${randomUUID().slice(0, 8)}.json`);
      await writeFile(file, JSON.stringify({ to, subject, kind, text, html, at: new Date() }, null, 2));
      log?.info?.(meta, 'email written to the local outbox');
      return { delivered: true };
    }
    log?.warn?.(meta, 'email not sent: SMTP is not configured');
    return { delivered: false, reason: 'not_configured' };
  } catch (err) {
    // Only the error class and code: SMTP errors can echo the message envelope.
    log?.error?.({ ...meta, error: err?.code ?? err?.name ?? 'Error' }, 'email delivery failed');
    return { delivered: false, reason: 'failed' };
  }
}

/** Test helpers. */
export const testOutbox = {
  all: () => [...sentInTests],
  last: (to) => [...sentInTests].reverse().find((m) => !to || m.to === to),
  clear: () => {
    sentInTests.length = 0;
  },
};
