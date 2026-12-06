import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ShieldAlert } from 'lucide-react';
import { useAuth } from '../AuthContext.jsx';
import { FullScreenLoader, PageLoader } from '../../../components/ui/GreenAppleLoader.jsx';
import { EmptyState } from '../../../components/ui/EmptyState.jsx';
import { PageHeader } from '../../../components/ui/Header.jsx';

/**
 * Route guard. The server enforces every permission; this only decides what
 * to show (login redirect / forbidden screen) for a better experience.
 */
export function RequireAuth({ roles, perms, allow, children }) {
  const { user, status } = useAuth();
  const location = useLocation();
  const { t } = useTranslation();

  if (status === 'loading') {
    return <PageLoader message={t('loading.session')} />;
  }
  if (!user) {
    return <Navigate to={loginPath(location)} replace />;
  }
  // perms: any one of these permissions opens the page; allow: a custom test.
  const refused =
    (roles && !roles.includes(user.role)) || (perms && !perms.some((p) => user.permissions?.includes(p))) || (allow && !allow(user));
  if (refused) {
    return (
      <>
        <PageHeader title={t('auth.forbiddenTitle')} />
        <div className="p-4">
          <EmptyState icon={ShieldAlert} title={t('auth.forbiddenTitle')} body={t('errors.FORBIDDEN')} />
        </div>
      </>
    );
  }
  return children;
}

/** Where the login screen should send someone afterwards ("/" needs no ?next=). */
export function loginPath(location) {
  const here = location.pathname + location.search;
  return here === '/' ? '/login' : `/login?next=${encodeURIComponent(here)}`;
}

/**
 * The whole app sits behind a session. While GET /auth/me is answering, only the
 * branded full-screen loader shows (never Home's content); without a session the
 * login screen; with one, the app. When a session ends later (a 401 anywhere),
 * AuthContext forgets the user and this sends them back to the login screen.
 * The server still checks every protected API on its own.
 */
export function RequireSession() {
  const { user, status, loggedOut } = useAuth();
  const location = useLocation();
  const { t } = useTranslation();
  if (status === 'loading') return <FullScreenLoader message={t('loading.session')} />;
  if (!user) return <Navigate to={loggedOut ? '/login' : loginPath(location)} replace />;
  return <Outlet />;
}
