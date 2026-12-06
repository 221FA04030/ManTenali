import { Navigate } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext.jsx';
import { can } from '../../auth/access.js';
import { firstScreen } from './nav.js';

/** /admin: the dashboard, or for roles without it, the first screen they may open. */
export function AdminIndex({ dashboard }) {
  const { user } = useAuth();
  if (can(user, 'dashboard.view')) return dashboard;
  const to = firstScreen(user);
  return <Navigate to={to === '/admin' ? '/' : to} replace />;
}
