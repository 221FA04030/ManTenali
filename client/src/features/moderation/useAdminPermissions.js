import { useAuth } from '../auth/AuthContext.jsx';
import { can } from '../auth/access.js';

/**
 * Whether to SHOW admin-only controls. This is presentation only: the server
 * re-checks the role from its own database on every moderation request.
 */
export function useAdminPermissions() {
  const { user } = useAuth();
  const canModerate = can(user, 'moderation.manage');
  return { isAdmin: canModerate, canModerate };
}
