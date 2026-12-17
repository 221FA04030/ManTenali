import * as authService from './auth.service.js';
import { toSelfWithAccess } from '../users/users.service.js';
import { ok, created } from '../../common/utils/response.js';
import { setSessionCookie, clearSessionCookie } from '../../common/utils/jwt.js';

export async function register(req, res) {
  const { user, emailSent } = await authService.register(req.validated.body, req.log);
  // Signed in straight away, but until the email is confirmed the session only reaches the
  // "check your inbox" screen (see authenticate).
  setSessionCookie(res, user);
  return created(res, { ...(await toSelfWithAccess(user)), verificationEmailSent: emailSent, verificationSentAt: emailSent ? new Date() : null });
}

export async function login(req, res) {
  const { remember = true, ...credentials } = req.validated.body;
  const user = await authService.login(credentials);
  setSessionCookie(res, user, { remember });
  return ok(res, await toSelfWithAccess(user));
}

export async function google(req, res) {
  const { remember = true, idToken } = req.validated.body;
  const user = await authService.loginWithGoogle({ idToken }, req.log);
  setSessionCookie(res, user, { remember });
  return ok(res, await toSelfWithAccess(user));
}

export async function logout(_req, res) {
  clearSessionCookie(res);
  return ok(res, { loggedOut: true });
}

export async function logoutAll(req, res) {
  const result = await authService.logoutEverywhere(req.user.id);
  clearSessionCookie(res);
  return ok(res, result);
}

export async function me(req, res) {
  return ok(res, await authService.me(req.user.id));
}

export async function resendVerification(req, res) {
  return ok(res, await authService.resendVerification(req.user.id, req.log));
}

export async function verifyEmail(req, res) {
  const { verified } = await authService.verifyEmail(req.validated.body);
  return ok(res, { verified });
}

export async function forgotPassword(req, res) {
  // requestId ties every [FORGOT_PASSWORD] line, including the background send, to this request.
  await authService.forgotPassword(req.validated.body, req.log?.child?.({ requestId: req.id }) ?? req.log);
  // The same answer whether or not the address has an account.
  return ok(res, { requested: true });
}

export async function checkResetLink(req, res) {
  return ok(res, await authService.checkResetLink(req.validated.body));
}

export async function resetPassword(req, res) {
  const result = await authService.resetPassword(req.validated.body, req.log);
  // Every session has just been ended; end this browser's too, so it signs in afresh.
  clearSessionCookie(res);
  return ok(res, result);
}
