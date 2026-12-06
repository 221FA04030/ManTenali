/**
 * Role-based access control: the permission catalogue and the built-in roles.
 *
 * Every admin endpoint asks for a permission (never a role name), and a user's
 * permissions come only from their role as stored on the server: built-in
 * roles are defined here in code (so nobody can edit them through the API);
 * custom roles live in the `roles` collection and can only hold permissions
 * from this catalogue. Unknown role or permission: no access (deny by default).
 */

/** Every permission, grouped for the admin screens, with a plain description. */
export const PERMISSION_GROUPS = Object.freeze([
  {
    key: 'overview',
    label: 'Overview',
    permissions: [
      { key: 'dashboard.view', label: 'View dashboard', description: 'See the admin dashboard: counts, trends and recent activity.' },
      { key: 'analytics.view', label: 'View analytics', description: 'See feature usage and activity analytics.' },
    ],
  },
  {
    key: 'users',
    label: 'Users & access',
    permissions: [
      { key: 'users.view', label: 'View users', description: 'Search users and open their profile, email, role and activity.' },
      { key: 'users.manage', label: 'Suspend & reactivate users', description: 'Suspend (block) or reactivate accounts below your own level.' },
      { key: 'users.assign_roles', label: 'Assign roles', description: 'Give users a role, never one with more permissions than your own.' },
      { key: 'roles.manage', label: 'Manage roles', description: 'Create, edit and delete custom roles and their permissions.' },
      { key: 'audit.view', label: 'View audit log', description: 'See who changed roles, permissions and account status, and when.' },
    ],
  },
  {
    key: 'moderation',
    label: 'Moderation',
    permissions: [
      { key: 'reports.manage', label: 'Handle reports', description: 'Review reported content and users, and act on reports.' },
      { key: 'moderation.manage', label: 'Moderate content', description: 'Archive, restore or permanently delete any content, and see the moderation history.' },
      { key: 'community.manage', label: 'Moderate community', description: "Edit or remove other people's posts, comments and reviews." },
      { key: 'marketplace.manage', label: 'Manage classifieds', description: 'Review, approve, reject and feature marketplace ads.' },
    ],
  },
  {
    key: 'content',
    label: 'Content',
    permissions: [
      { key: 'news.manage', label: 'Manage news', description: 'Write, edit, publish and import news.' },
      { key: 'events.manage', label: 'Manage events', description: 'Create and edit events, and review event submissions.' },
      { key: 'offers.manage', label: 'Manage offers', description: 'Create and edit offers for any business.' },
      { key: 'businesses.manage', label: 'Manage listings', description: 'Add, edit, verify and archive businesses, services and health listings, and review submissions.' },
      { key: 'categories.manage', label: 'Manage categories', description: 'Add and edit categories and types.' },
    ],
  },
]);

export const PERMISSIONS = Object.freeze(PERMISSION_GROUPS.flatMap((g) => g.permissions.map((p) => p.key)));
const ALL = new Set(PERMISSIONS);
export const isPermission = (key) => ALL.has(key);

/** Built-in roles. `rank` only orders them on screen; authority is always decided by permissions. */
export const BUILT_IN_ROLES = Object.freeze([
  {
    key: 'super_admin',
    name: 'Super Admin',
    description: 'Full access, including roles, permissions and the audit log.',
    permissions: PERMISSIONS,
    rank: 100,
  },
  {
    key: 'admin',
    name: 'Admin',
    description: 'Runs the app: users, content, moderation and analytics. Cannot change roles themselves.',
    permissions: PERMISSIONS.filter((p) => p !== 'roles.manage'),
    rank: 80,
  },
  {
    key: 'moderator',
    name: 'Moderator',
    description: 'Keeps the community safe: reports, content moderation, classifieds.',
    permissions: ['dashboard.view', 'users.view', 'reports.manage', 'moderation.manage', 'community.manage', 'marketplace.manage'],
    rank: 60,
  },
  {
    key: 'content_manager',
    name: 'Content Manager',
    description: 'Looks after news, events, offers, listings and categories.',
    permissions: ['dashboard.view', 'news.manage', 'events.manage', 'offers.manage', 'businesses.manage', 'categories.manage'],
    rank: 50,
  },
  {
    key: 'support',
    name: 'Support',
    description: 'Helps people: can look up users, but cannot change accounts or roles.',
    permissions: ['dashboard.view', 'users.view'],
    rank: 40,
  },
  {
    key: 'owner',
    name: 'Business owner',
    description: 'A regular account that manages its own businesses and their offers. No admin access.',
    permissions: [],
    rank: 10,
  },
  {
    key: 'user',
    name: 'Regular user',
    description: 'Uses the app: posts, ads, saves, reviews. No admin access.',
    permissions: [],
    rank: 0,
  },
]);

export const BUILT_IN = new Map(BUILT_IN_ROLES.map((r) => [r.key, r]));
export const isBuiltInRole = (key) => BUILT_IN.has(key);
