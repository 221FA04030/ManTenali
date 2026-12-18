import { createHash, randomBytes } from 'node:crypto';
import * as usersService from '../users/users.service.js';
import { isEmailVerified } from '../users/users.model.js';
import { verifyGoogleIdToken } from '../../common/integrations/googleAuth.js';
import { sendEmail, maskEmail } from '../../common/integrations/email.js';
import { AppError } from '../../common/errors/index.js';
import { getEnv } from '../../config/env.js';
import { timed } from '../../common/utils/requestContext.js';
import { verificationEmail, passwordResetEmail, passwordChangedEmail, welcomeEmail } from './auth.emails.js';

export const VERIFY_LINK_HOURS = 24;
export const RESET_LINK_MINUTES = 15;
/** How long before another verification or reset email may be sent to the same account. */
export const RESEND_COOLDOWN_SECONDS = 60;

// Unknown emails still pay the bcrypt cost (compared against a throwaway hash)
// so response timing doesn't reveal which emails are registered.
let dummyHashPromise;
const dummyHash = () => (dummyHashPromise ??= usersService.hashPassword(`dummy-${Date.now()}-${Math.random()}`));

function assertNotBlocked(user) {
  if (user.status === 'blocked') throw AppError.forbidden('This account has been blocked.');
}

/** A new one-time token: 256 random bits for the link, and the SHA-256 hash we store. */
export function newLinkToken() {
  const token = randomBytes(32).toString('base64url');
  return { token, tokenHash: hashLinkToken(token) };
}
export const hashLinkToken = (token) => createHash('sha256').update(String(token)).digest('hex');

// The token travels in the URL fragment (#token=...), which browsers never send to a server,
// so it stays out of hosting logs and Referer headers.
const linkTo = (page, token) => `${getEnv().APP_BASE_URL}/${page}#token=${token}`;

const badLink = () =>
  AppError.validation('This link has expired or has already been used.', [{ field: 'body.token', message: 'invalid_or_expired' }]);

const secondsSince = (date) => (date ? (Date.now() - new Date(date).getTime()) / 1000 : Infinity);

/** Create a verification link for an unconfirmed account and email it. */
async function sendVerificationLink(user, log) {
  const { token, tokenHash } = newLinkToken();
  await usersService.setEmailVerificationLink(user._id, { tokenHash, expiresAt: new Date(Date.now() + VERIFY_LINK_HOURS * 3_600_000) });
  const message = verificationEmail({ name: user.name, language: user.language, url: linkTo('verify-email', token), hours: VERIFY_LINK_HOURS });
  return sendEmail({ to: user.email, kind: 'verify_email', ...message }, log);
}

/** Email/password sign-up: the account starts unconfirmed and a verification email goes out. */
export async function register(input, log) {
  const user = await usersService.createWithPassword(input);
  const { accepted } = await sendVerificationLink(user, log);
  return { user, emailSent: accepted };
}

/** Built ahead of the first unknown-email sign-in, so that one does not pay for a hash and a compare. */
export const warmDummyHash = () => dummyHash();

export async function login({ email, password }) {
  // Each step is timed into Server-Timing (lookup, verify), so slow sign-ins can be split up in production.
  const user = await timed('lookup', () => usersService.findByEmailWithPassword(email));
  const hash = user?.passwordHash ?? (await dummyHash());
  const valid = await timed('verify', () => usersService.verifyPassword(password, hash));
  if (!user || !user.passwordHash || !valid) {
    throw AppError.unauthenticated('Email or password is incorrect.');
  }
  assertNotBlocked(user);
  // An unconfirmed account may sign in, but only reaches the "confirm your email" screen
  // (authenticate refuses everything else).
  return user;
}

/**
 * Google sign-in. The ID token is verified with Google's keys for our client id (never trusted
 * as sent); a first sign-in creates the account and gets a welcome email.
 */
export async function loginWithGoogle({ idToken }, log) {
  const identity = await verifyGoogleIdToken(idToken);
  const { user, created } = await usersService.findOrCreateFromGoogle(identity);
  assertNotBlocked(user);
  if (created && user.email) {
    const message = welcomeEmail({ name: user.name, language: user.language, url: getEnv().APP_BASE_URL });
    sendEmail({ to: user.email, kind: 'welcome', ...message }, log).catch(() => {});
  }
  return user;
}

/** "Sign out of all devices": ends every session of this account, this one included. */
export async function logoutEverywhere(userId) {
  await usersService.endAllSessions(userId);
  return { loggedOut: true, everywhere: true };
}

export async function me(userId) {
  return usersService.getSelf(userId);
}

/**
 * Send a fresh verification email to the signed-in, unconfirmed account. The earlier link stops
 * working. At most one email per RESEND_COOLDOWN_SECONDS (the route also limits per hour).
 */
export async function resendVerification(userId, log) {
  const user = await usersService.findByIdForLinks(userId);
  if (!user) throw AppError.unauthenticated();
  if (isEmailVerified(user)) return { alreadyVerified: true, emailSent: false, retryAfter: 0 };
  const waited = secondsSince(user.emailVerification?.sentAt);
  if (waited < RESEND_COOLDOWN_SECONDS) {
    const retryAfter = Math.ceil(RESEND_COOLDOWN_SECONDS - waited);
    throw new AppError('RATE_LIMITED', `Please wait ${retryAfter} seconds before asking for another email.`, [
      { field: 'retryAfter', message: String(retryAfter) },
    ]);
  }
  const { accepted } = await sendVerificationLink(user, log);
  return { alreadyVerified: false, emailSent: accepted, retryAfter: RESEND_COOLDOWN_SECONDS };
}

/** Open a verification link: confirms the email once; expired, replaced or used links fail. */
export async function verifyEmail({ token }) {
  const user = await usersService.consumeEmailVerification(hashLinkToken(token));
  if (!user) throw badLink();
  return { verified: true, userId: String(user._id) };
}

/** The reset email (template in auth.emails.js), sent through the configured provider. */
export function sendPasswordResetEmail(user, resetUrl, log) {
  const message = passwordResetEmail({ name: user.name, language: user.language, url: resetUrl, minutes: RESET_LINK_MINUTES });
  return sendEmail({ to: user.email, kind: 'password_reset', ...message }, log);
}

/**
 * "Forgot password?". Always answers the same way, whether or not the address has an account,
 * and sends in the background so timing does not tell either. Blocked accounts get nothing;
 * a second request within the cooldown is ignored. A new link replaces any earlier one, which
 * stops working. If the provider refuses the email, the new link is removed again, so no
 * unusable link is left behind and the person can ask again straight away.
 */
export async function forgotPassword({ email }, log) {
  // Every step is logged (address masked, never the token), because the person is always told the
  // same thing and the log is the only place that says what really happened.
  const to = maskEmail(email);
  log?.info?.({ to }, '[FORGOT_PASSWORD] Request received');
  log?.info?.({ to }, '[FORGOT_PASSWORD] Email validation completed');
  const user = await usersService.findByEmailForLinks(email);
  if (!user || !user.email) {
    log?.info?.({ to }, '[FORGOT_PASSWORD] No email sent: no account uses this address');
    return;
  }
  if (user.status === 'blocked') {
    log?.info?.({ to }, '[FORGOT_PASSWORD] No email sent: the account is blocked');
    return;
  }
  const waited = secondsSince(user.passwordReset?.sentAt);
  if (waited < RESEND_COOLDOWN_SECONDS) {
    log?.info?.({ to, retryAfterS: Math.ceil(RESEND_COOLDOWN_SECONDS - waited) }, '[FORGOT_PASSWORD] No email sent: a link was sent less than a minute ago');
    return;
  }
  const { token, tokenHash } = newLinkToken();
  log?.info?.({ to }, '[FORGOT_PASSWORD] Reset token generated');
  await usersService.setPasswordResetLink(user._id, { tokenHash, expiresAt: new Date(Date.now() + RESET_LINK_MINUTES * 60_000) });
  log?.info?.({ to, expiresInMin: RESET_LINK_MINUTES }, '[FORGOT_PASSWORD] Reset token stored');
  // The answer does not wait for the provider: a slower answer for real accounts would tell
  // anyone which addresses are registered. The send is still awaited (below) and its result logged.
  deliverResetLink(user, token, tokenHash, log);
}

/** Send the reset email, log the outcome, and remove the link again if it could not be sent. */
async function deliverResetLink(user, token, tokenHash, log) {
  const to = maskEmail(user.email);
  try {
    const provider = getEnv().EMAIL_PROVIDER;
    const name = { brevo: 'Brevo', resend: 'Resend', smtp: 'SMTP' }[provider] ?? 'the local outbox';
    log?.info?.({ to, provider }, `[FORGOT_PASSWORD] Sending email through ${name}`);
    const result = await sendPasswordResetEmail(user, linkTo('reset-password', token), log);
    if (result.accepted) {
      log?.info?.({ to, provider, emailId: result.id }, `[FORGOT_PASSWORD] ${name} accepted email: ${result.id ?? '(no id)'}`);
      return;
    }
    await usersService.clearPasswordResetLink(user._id, tokenHash);
    log?.error?.({ to, reason: result.reason }, '[FORGOT_PASSWORD] Email not sent; the unused reset link was removed (see the provider error above)');
  } catch (err) {
    log?.error?.({ to, error: err?.name ?? 'Error', detail: String(err?.message ?? '').slice(0, 200) }, '[FORGOT_PASSWORD] Sending the reset email failed');
  }
}

/** Whether a reset link can still be used, so the page can say so before asking for a password. */
export async function checkResetLink({ token }) {
  return { valid: await usersService.isPasswordResetLinkValid(hashLinkToken(token)) };
}

/**
 * Use a reset link: new password, link removed, signed out everywhere, and a
 * "your password was changed" email to the account.
 */
export async function resetPassword({ token, password }, log) {
  const user = await usersService.resetPasswordWithLink(hashLinkToken(token), password);
  if (!user) throw badLink();
  const when = new Date().toLocaleString(user.language === 'te' ? 'te-IN' : 'en-IN', {
    timeZone: 'Asia/Kolkata',
    dateStyle: 'medium',
    timeStyle: 'short',
  });
  const message = passwordChangedEmail({ name: user.name, language: user.language, url: `${getEnv().APP_BASE_URL}/login`, when });
  sendEmail({ to: user.email, kind: 'password_changed', ...message }, log).catch(() => {});
  return { reset: true };
}
