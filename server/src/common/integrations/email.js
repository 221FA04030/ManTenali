import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import nodemailer from 'nodemailer';
import { Resend } from 'resend';
import { getEnv } from '../../config/env.js';

/**
 * Sends account email with Resend (when RESEND_API_KEY is set) or over SMTP (SMTP_HOST).
 * Replacing the provider touches only this file and its settings.
 *
 * Without either (local development and tests) nothing is sent: in development each message
 * is written as a JSON file to EMAIL_OUTBOX_DIR when that is set, and in tests it is kept in
 * memory (sentInTests). Production refuses to start without a provider (config/env.js), so
 * there is no silent fallback there.
 *
 * "Accepted" means the provider took the message for delivery. Whether it then reached the
 * inbox, bounced or was marked as spam is only known to the provider (Resend dashboard > Emails).
 *
 * Message bodies carry one-time links: they are never logged. Nor is the API key.
 */

let transport;
let transportKey;
let resendClient;
let resendKey;
const sentInTests = [];

function getResend(env) {
  if (!resendClient || resendKey !== env.RESEND_API_KEY) {
    resendClient = new Resend(env.RESEND_API_KEY);
    resendKey = env.RESEND_API_KEY;
  }
  return resendClient;
}

const EMAIL_IN_TEXT = /[^\s@<>"'(),;:]+@[^\s@<>"'(),;:]+\.[a-z]{2,}/gi;
/** A provider's error message, with any email address in it masked (Resend's can include one). */
const safeProviderMessage = (message) => String(message ?? '').replace(EMAIL_IN_TEXT, (m) => maskEmail(m)).slice(0, 300);

/** Send one message through Resend. Its SDK reports API errors as { error } instead of throwing. */
async function sendWithResend(env, message, meta, log) {
  const { data, error } = await getResend(env).emails.send({
    from: env.EMAIL_FROM,
    to: [message.to],
    subject: message.subject,
    html: message.html,
    text: message.text,
    tags: [{ name: 'kind', value: message.kind }],
  });
  if (error) {
    // The error name and status say what went wrong (invalid_from_address, validation_error 403 for an
    // unverified sending domain, rate_limit_exceeded...) without the message body or the key.
    log?.error?.(
      { ...meta, provider: 'resend', error: error.name, statusCode: error.statusCode ?? null, detail: safeProviderMessage(error.message) },
      'email refused by the provider',
    );
    return { accepted: false, reason: 'failed' };
  }
  log?.info?.({ ...meta, provider: 'resend', emailId: data?.id }, 'email accepted by the provider');
  return { accepted: true, id: data?.id ?? null };
}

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
  return Boolean(getEnv().EMAIL_PROVIDER);
}

/**
 * Send one message. Resolves to { accepted: true, id } when the provider took it for delivery,
 * or { accepted: false, reason }; never throws, so a mail outage cannot break sign-up or reveal
 * anything to the caller.
 */
export async function sendEmail({ to, subject, html, text, kind }, log) {
  const env = getEnv();
  const meta = { kind, to: maskEmail(to) };
  try {
    if (env.EMAIL_PROVIDER === 'resend') return await sendWithResend(env, { to, subject, html, text, kind }, meta, log);
    if (env.EMAIL_PROVIDER === 'smtp') {
      const info = await getTransport(env).sendMail({ from: env.EMAIL_FROM, to, subject, html, text });
      log?.info?.({ ...meta, provider: 'smtp', messageId: info.messageId }, 'email accepted by the provider');
      return { accepted: true, id: info.messageId ?? null };
    }
    if (env.isTest) {
      sentInTests.push({ to, subject, html, text, kind, at: new Date() });
      return { accepted: true, id: null };
    }
    if (env.EMAIL_OUTBOX_DIR && !env.isProduction) {
      const dir = path.resolve(env.EMAIL_OUTBOX_DIR);
      await mkdir(dir, { recursive: true });
      const file = path.join(dir, `${Date.now()}-${kind}-${randomUUID().slice(0, 8)}.json`);
      await writeFile(file, JSON.stringify({ to, subject, kind, text, html, at: new Date() }, null, 2));
      log?.info?.(meta, 'email written to the local outbox');
      return { accepted: true, id: null };
    }
    log?.warn?.(meta, 'email not sent: no email provider is configured');
    return { accepted: false, reason: 'not_configured' };
  } catch (err) {
    // Only the error class and code: SMTP errors can echo the message envelope. Network failures
    // reaching Resend land here too.
    log?.error?.({ ...meta, provider: env.EMAIL_PROVIDER, error: err?.code ?? err?.name ?? 'Error' }, 'email delivery failed');
    return { accepted: false, reason: 'failed' };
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
