import { createContext, useCallback, useContext, useEffect, useMemo, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { authApi, authKeys } from './api.js';
import { errorMessageKey, isServerWaking, setUnauthorizedHandler } from '../../lib/apiClient.js';
import { useToast } from '../../components/ui/Toast.jsx';
import { clearCaches } from '../../lib/persistedCache.js';
import { takeEarlySession } from '../../lib/earlyRequests.js';

/**
 * Session state. The session itself is an httpOnly cookie the browser JS can't
 * read; we only know who is logged in by asking GET /auth/me.
 */
const AuthContext = createContext({
  user: null,
  status: 'loading',
  waking: false,
  loggedOut: false,
  setSessionUser: () => {},
  logout: async () => {},
  logoutEverywhere: async () => {},
  refresh: async () => {},
});

export function AuthProvider({ children }) {
  const queryClient = useQueryClient();
  const { t, i18n } = useTranslation();
  const toast = useToast();

  const meQuery = useQuery({
    queryKey: authKeys.me,
    queryFn: async () => {
      // The answer public/early.js asked for while the app's code was downloading (first load only).
      const early = await takeEarlySession();
      if (early) return early.user;
      try {
        // null: no session cookie was sent, nobody is signed in (public pages ask too).
        return await authApi.me();
      } catch (err) {
        // 401/403: a session cookie was sent but has ended (expired, signed out elsewhere, blocked).
        if (err?.status === 401 || err?.status === 403) return null;
        throw err;
      }
    },
    staleTime: 5 * 60_000,
    // A sleeping or busy server is not "signed out". While the hosted API is waking up (TIMEOUT,
    // 502-504; measured at ~2.5 minutes) ask again, at most 6 more times (about 3 minutes with the
    // 30 s timeout), and say so (`waking`); other server errors get two more tries. This GET
    // changes nothing on the server, so repeating it is safe. Then the guards show an error with
    // Retry and keep the session (see `status`). Offline (NETWORK_ERROR) fails at once.
    retry: (count, err) => (isServerWaking(err) ? count < 6 : count < 2 && err?.code !== 'NETWORK_ERROR'),
    retryDelay: (count) => Math.min(1000 * 2 ** count, 5000),
  });

  const user = meQuery.data ?? null;
  // True right after the person logged out themselves: the login screen then
  // opens plainly, not as "log in to get back to the page you were on".
  const loggedOut = useRef(false);

  const setSessionUser = useCallback(
    (next) => {
      if (next) loggedOut.current = false;
      queryClient.setQueryData(authKeys.me, next);
      if (next?.language && next.language !== i18n.language) i18n.changeLanguage(next.language);
    },
    [queryClient, i18n],
  );

  // Any 401 from the API means the session ended: forget the user so guards redirect.
  // If someone was signed in, say why they are back at the login screen.
  useEffect(() => {
    setUnauthorizedHandler(() => {
      if (!queryClient.getQueryData(authKeys.me)) return;
      queryClient.setQueryData(authKeys.me, null);
      toast.warning(t('toasts.sessionEnded.title'), { description: t('toasts.sessionEnded.desc') });
    });
    return () => setUnauthorizedHandler(null);
  }, [queryClient, toast, t]);

  // everywhere: "Sign out of all devices" (every session of the account ends, server-side).
  const signOut = useCallback(async ({ everywhere = false } = {}) => {
    try {
      await (everywhere ? authApi.logoutAll() : authApi.logout());
    } catch (err) {
      // 401: the session had already ended, so the user is logged out anyway.
      // Anything else (offline, server error): the session may still be valid, so stay logged in and say so.
      if (err?.status !== 401) {
        toast.error(t('toasts.logoutFailed'), { description: t(errorMessageKey(err)) });
        return false;
      }
    }
    loggedOut.current = true;
    queryClient.setQueryData(authKeys.me, null);
    // Drop any user-specific cached data (favorites, own reviews, admin lists).
    queryClient.removeQueries({ predicate: (q) => q.queryKey[0] !== 'auth' });
    clearCaches(); // saved Home copies can include this person's likes
    const done = everywhere ? 'toasts.loggedOutAll' : 'toasts.loggedOut';
    toast.success(t(`${done}.title`), { description: t(`${done}.desc`) });
    return true;
  }, [queryClient, toast, t]);
  const logout = useCallback(() => signOut(), [signOut]);
  const logoutEverywhere = useCallback(() => signOut({ everywhere: true }), [signOut]);

  const value = useMemo(
    () => ({
      user,
      // 'error': we could not ask the server who this is (offline, server down, rate limited).
      // Only a 401/403 answer means signed out (the queryFn turns those into null).
      status: meQuery.isPending ? 'loading' : user ? 'authenticated' : meQuery.isError ? 'error' : 'anonymous',
      sessionError: meQuery.isError ? meQuery.error : null,
      // Still loading because the server is starting up: the loader says so instead of looking stuck.
      waking: meQuery.isPending && isServerWaking(meQuery.failureReason),
      loggedOut: loggedOut.current,
      setSessionUser,
      logout,
      logoutEverywhere,
      refresh: () => meQuery.refetch(),
    }),
    [user, meQuery, setSessionUser, logout, logoutEverywhere],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
