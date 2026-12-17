import { api } from '../../lib/apiClient.js';

export const authKeys = { me: ['auth', 'me'] };

export const authApi = {
  me: () => api.get('/auth/me', { skipAuthRedirect: true }).then((r) => r.data),
  login: (body) => api.post('/auth/login', body, { skipAuthRedirect: true }).then((r) => r.data),
  register: (body) => api.post('/auth/register', body).then((r) => r.data),
  google: (idToken, { remember = true } = {}) => api.post('/auth/google', { idToken, remember }, { skipAuthRedirect: true }).then((r) => r.data),
  logout: () => api.post('/auth/logout', undefined, { skipAuthRedirect: true }).then((r) => r.data),
  logoutAll: () => api.post('/auth/logout-all', undefined, { skipAuthRedirect: true }).then((r) => r.data),
  resendVerification: () => api.post('/auth/resend-verification', undefined, { skipAuthRedirect: true }).then((r) => r.data),
  verifyEmail: (token) => api.post('/auth/verify-email', { token }, { skipAuthRedirect: true }).then((r) => r.data),
  forgotPassword: (email) => api.post('/auth/forgot-password', { email }, { skipAuthRedirect: true }).then((r) => r.data),
  checkResetLink: (token) => api.post('/auth/reset-password/check', { token }, { skipAuthRedirect: true }).then((r) => r.data),
  resetPassword: (body) => api.post('/auth/reset-password', body, { skipAuthRedirect: true }).then((r) => r.data),
  updateMe: (body) => api.patch('/users/me', body).then((r) => r.data),
};
