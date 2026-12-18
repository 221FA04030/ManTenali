import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import nodemailer from 'nodemailer';
import { Resend } from 'resend';
import { getEnv } from '../../config/env.js';

/**
 * Sends account email with Brevo (BREVO_API_KEY), else Resend (RESEND_API_KEY), else SMTP (SMTP_HOST).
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

const BREVO_API = 'https://api.brevo.com/v3';

/**
 * Whether account email works on this server, for /health: the provider, the startup check's
 * outcome and the last send's outcome (with the provider's error code when it refused, such as
 * Brevo's "unauthorized" for an API key or an IP address it does not accept). Never an address,
 * key, message or id.
 */
const emailState = { setup: null, lastSend: null, lastSendError: null, lastSendAt: null };
const noteSend = (result, error = null) => {
  emailState.lastSend = result;
  emailState.lastSendError = error;
  emailState.lastSendAt = new Date().toISOString();
};
export function getEmailStatus(env = getEnv()) {
  return { provider: env.EMAIL_PROVIDER ?? null, ...emailState };
}
const noteSetup = (result) => {
  emailState.setup = result.ok ? 'ok' : result.problem ?? 'problem';
  return result;
};

/** "ManaVignan <a@b.in>" -> { name: 'ManaVignan', email: 'a@b.in' }; a bare address has no name. */
export function parseSender(sender) {
  const value = String(sender ?? '').trim();
  const bare = /^([^\s@<>"]+@[^\s@<>"]+)$/.exec(value);
  if (bare) return { email: bare[1] };
  const named = /^"?([^"<]*?)"?\s*<([^\s@<>]+@[^\s@<>]+)>$/.exec(value);
  if (!named) return null;
  return named[1].trim() ? { name: named[1].trim(), email: named[2] } : { email: named[2] };
}

async function brevo(env, path, init = {}) {
  const res = await withTimeout(
    fetch(`${BREVO_API}${path}`, {
      ...init,
      headers: { 'api-key': env.BREVO_API_KEY, accept: 'application/json', 'content-type': 'application/json', ...init.headers },
    }),
    15000,
  );
  const body = await res.json().catch(() => ({}));
  return { status: res.status, ok: res.ok, body };
}

/** Send one message through Brevo's transactional email API. */
async function sendWithBrevo(env, message, meta, log) {
  const sender = parseSender(env.EMAIL_SENDER);
  // TEMP diagnostics: never the key, the body or the full address.
  if (!sender) log?.error?.({ ...meta, provider: 'brevo' }, '[BREVO] EMAIL_FROM could not be read as a sender address; Brevo will refuse the email');
  log?.info?.({ ...meta, provider: 'brevo', hasSender: Boolean(sender) }, '[BREVO] API request started');
  const { status, ok, body } = await brevo(env, '/smtp/email', {
    method: 'POST',
    body: JSON.stringify({
      sender,
      to: [{ email: message.to }],
      subject: message.subject,
      htmlContent: message.html,
      textContent: message.text,
      tags: [message.kind],
    }),
  });
  log?.info?.({ ...meta, provider: 'brevo', statusCode: status, ok }, '[BREVO] Response status received');
  if (!ok) {
    log?.error?.(
      { ...meta, provider: 'brevo', error: body?.code ?? 'error', statusCode: status, detail: safeProviderMessage(body?.message) },
      'email refused by the provider',
    );
    noteSend('refused', `${status}${body?.code ? ` ${String(body.code).slice(0, 40)}` : ''}`);
    return { accepted: false, reason: 'failed' };
  }
  noteSend('accepted');
  log?.info?.({ ...meta, provider: 'brevo', emailId: body?.messageId }, 'email accepted by the provider');
  return { accepted: true, id: body?.messageId ?? null };
}

/** Send one message through Resend. Its SDK reports API errors as { error } instead of throwing. */
async function sendWithResend(env, message, meta, log) {
  const { data, error } = await getResend(env).emails.send({
    from: env.EMAIL_SENDER,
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
    noteSend('refused', `${error.statusCode ?? ''} ${String(error.name ?? '').slice(0, 40)}`.trim());
    return { accepted: false, reason: 'failed' };
  }
  noteSend('accepted');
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

/** The domain of a sender like "ManaVignan <no-reply@example.in>" or "no-reply@example.in". */
export function senderDomain(sender) {
  return /@([^\s@<>]+)>?\s*$/.exec(String(sender ?? ''))?.[1]?.toLowerCase() ?? null;
}

const withTimeout = (promise, ms) =>
  Promise.race([promise, new Promise((_, reject) => setTimeout(() => reject(Object.assign(new Error('timeout'), { name: 'TimeoutError' })), ms))]);

/**
 * Startup check, so the log says plainly whether account emails can work (password reset fails
 * silently for users otherwise: they are always told "if an account exists, we sent a link").
 * Never logs the key. Resolves to { provider, ok, problem? }; never throws.
 */
export async function checkEmailSetup(log, env = getEnv()) {
  return noteSetup(await checkEmailSetupOnce(log, env));
}

async function checkEmailSetupOnce(log, env) {
  const domain = senderDomain(env.EMAIL_SENDER);
  if (!env.EMAIL_PROVIDER) {
    log?.warn?.('[EMAIL] No email provider configured (BREVO_API_KEY, RESEND_API_KEY or SMTP_HOST): account emails are not sent');
    return { provider: null, ok: false, problem: 'not_configured' };
  }
  if (env.EMAIL_PROVIDER === 'smtp') {
    log?.info?.({ provider: 'smtp', senderDomain: domain }, '[EMAIL] Account emails are sent over SMTP');
    return { provider: 'smtp', ok: true };
  }
  if (env.EMAIL_PROVIDER === 'brevo') return checkBrevo(env, log);
  if (domain === 'resend.dev') {
    log?.warn?.(
      { provider: 'resend', senderDomain: domain },
      "[EMAIL] Sender is Resend's test address: Resend delivers ONLY to the Resend account owner's own email and refuses every other recipient. Verify a domain in Resend and set EMAIL_FROM to an address on it",
    );
  }
  try {
    const { data, error } = await withTimeout(getResend(env).domains.list(), 8000);
    if (error?.name === 'restricted_api_key') {
      // A "sending access" key: valid, but it may not list domains.
      log?.info?.({ provider: 'resend', senderDomain: domain }, '[EMAIL] Resend key accepted (sending-only key, sender domain not checked)');
      return { provider: 'resend', ok: true };
    }
    if (error) {
      log?.error?.(
        { provider: 'resend', error: error.name, statusCode: error.statusCode ?? null, detail: safeProviderMessage(error.message) },
        '[EMAIL] Resend refused the API key: no account email can be sent. Check RESEND_API_KEY',
      );
      return { provider: 'resend', ok: false, problem: error.name };
    }
    if (domain === 'resend.dev') return { provider: 'resend', ok: true, problem: 'test_sender' };
    const found = (data?.data ?? []).find((d) => d.name?.toLowerCase() === domain);
    if (!found) {
      log?.error?.({ provider: 'resend', senderDomain: domain }, '[EMAIL] The sender domain is not added to Resend: every email will be refused. Add and verify it in Resend > Domains');
      return { provider: 'resend', ok: false, problem: 'domain_missing' };
    }
    if (found.status !== 'verified') {
      log?.error?.({ provider: 'resend', senderDomain: domain, domainStatus: found.status }, '[EMAIL] The sender domain is not verified in Resend yet: emails will be refused');
      return { provider: 'resend', ok: false, problem: 'domain_not_verified' };
    }
    log?.info?.({ provider: 'resend', senderDomain: domain }, '[EMAIL] Resend ready: key accepted, sender domain verified');
    return { provider: 'resend', ok: true };
  } catch (err) {
    log?.warn?.({ provider: 'resend', error: err?.name ?? 'Error' }, '[EMAIL] Could not reach Resend to check the setup (emails will still be tried)');
    return { provider: 'resend', ok: false, problem: 'unreachable' };
  }
}

/** Brevo: is the key accepted, and is EMAIL_FROM a confirmed (active) sender? Never logs the key. */
async function checkBrevo(env, log) {
  const sender = parseSender(env.EMAIL_SENDER)?.email?.toLowerCase();
  try {
    const { ok, status, body } = await brevo(env, '/senders');
    if (!ok) {
      log?.error?.(
        { provider: 'brevo', statusCode: status, error: body?.code ?? 'error', detail: safeProviderMessage(body?.message) },
        '[EMAIL] Brevo refused the API key: no account email can be sent. Check BREVO_API_KEY',
      );
      return { provider: 'brevo', ok: false, problem: body?.code ?? 'refused' };
    }
    const found = (body?.senders ?? []).find((s) => s.email?.toLowerCase() === sender);
    if (!found) {
      log?.error?.({ provider: 'brevo', sender: maskEmail(sender) }, '[EMAIL] EMAIL_FROM is not a sender in Brevo: add it in Brevo > Senders and confirm it');
      return { provider: 'brevo', ok: false, problem: 'sender_missing' };
    }
    if (found.active === false) {
      log?.error?.({ provider: 'brevo', sender: maskEmail(sender) }, '[EMAIL] The Brevo sender is not confirmed yet: open the confirmation email Brevo sent to it');
      return { provider: 'brevo', ok: false, problem: 'sender_not_confirmed' };
    }
    log?.info?.({ provider: 'brevo', sender: maskEmail(sender) }, '[EMAIL] Brevo ready: key accepted, sender confirmed');
    return { provider: 'brevo', ok: true };
  } catch (err) {
    log?.warn?.({ provider: 'brevo', error: err?.name ?? 'Error' }, '[EMAIL] Could not reach Brevo to check the setup (emails will still be tried)');
    return { provider: 'brevo', ok: false, problem: 'unreachable' };
  }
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
    if (env.EMAIL_PROVIDER === 'brevo') return await sendWithBrevo(env, { to, subject, html, text, kind }, meta, log);
    if (env.EMAIL_PROVIDER === 'resend') return await sendWithResend(env, { to, subject, html, text, kind }, meta, log);
    if (env.EMAIL_PROVIDER === 'smtp') {
      const info = await getTransport(env).sendMail({ from: env.EMAIL_SENDER, to, subject, html, text });
      noteSend('accepted');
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
    noteSend('failed', String(err?.code ?? err?.name ?? 'Error').slice(0, 40));
    // cause: the network error under fetch's "fetch failed" (ENOTFOUND, ECONNRESET...), a code only.
    log?.error?.({ ...meta, provider: env.EMAIL_PROVIDER, error: err?.code ?? err?.name ?? 'Error', cause: err?.cause?.code ?? null }, 'email delivery failed');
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
