import {
  Activity,
  BarChart3,
  CalendarCheck,
  CalendarDays,
  Flag,
  FolderTree,
  ClipboardCheck,
  BedDouble,
  Bike,
  KeyRound,
  LayoutDashboard,
  MessagesSquare,
  ScrollText,
  ShieldAlert,
  ShoppingBag,
  Store,
  TicketPercent,
  UserX,
  Users,
} from 'lucide-react';

/**
 * The admin console's sections. Each item lists the permissions that open it
 * (any one is enough); the sidebar shows only what the signed-in person may
 * use, and the server checks the same permission on every request.
 * Every item opens a real screen backed by an existing API.
 */
export const NAV = [
  {
    key: 'overview',
    items: [
      { key: 'dashboard', to: '/admin', icon: LayoutDashboard, perms: ['dashboard.view'], end: true },
      { key: 'analytics', to: '/admin/metrics', icon: BarChart3, perms: ['analytics.view'] },
      { key: 'activity', to: '/admin/audit', icon: ScrollText, perms: ['audit.view', 'moderation.manage'] },
    ],
  },
  {
    key: 'people',
    items: [
      { key: 'users', to: '/admin/users', icon: Users, perms: ['users.view'], end: true, match: (l) => l.pathname.startsWith('/admin/users') && !l.search.includes('status=blocked') },
      { key: 'suspended', to: '/admin/users?status=blocked', icon: UserX, perms: ['users.view'], match: (l) => l.pathname === '/admin/users' && l.search.includes('status=blocked') },
      { key: 'roles', to: '/admin/roles', icon: KeyRound, perms: ['users.view', 'users.assign_roles', 'roles.manage'] },
    ],
  },
  {
    key: 'content',
    items: [
      { key: 'community', to: '/admin/moderation?type=post', icon: MessagesSquare, perms: ['moderation.manage'], match: (l) => l.pathname === '/admin/moderation' && /type=(post|comment)/.test(l.search) },
      { key: 'classifieds', to: '/admin/marketplace', icon: ShoppingBag, perms: ['marketplace.manage'], end: true, match: (l) => l.pathname.startsWith('/admin/marketplace') && !l.search.includes('view=') },
      { key: 'housing', to: '/admin/marketplace?view=housing', icon: BedDouble, perms: ['marketplace.manage'], match: (l) => l.pathname === '/admin/marketplace' && l.search.includes('view=housing') },
      { key: 'vehicleRentals', to: '/admin/marketplace?view=vehicleRentals', icon: Bike, perms: ['marketplace.manage'], match: (l) => l.pathname === '/admin/marketplace' && l.search.includes('view=vehicleRentals') },
      { key: 'events', to: '/admin/events', icon: CalendarDays, perms: ['events.manage'] },
      { key: 'eventSubmissions', to: '/admin/event-submissions', icon: CalendarCheck, perms: ['events.manage'] },
      { key: 'listings', to: '/admin/businesses', icon: Store, perms: ['businesses.manage'] },
      { key: 'submissions', to: '/admin/submissions', icon: ClipboardCheck, perms: ['businesses.manage'] },
      { key: 'offers', to: '/admin/moderation?type=offer', icon: TicketPercent, perms: ['moderation.manage'], match: (l) => l.pathname === '/admin/moderation' && l.search.includes('type=offer') },
      { key: 'categories', to: '/admin/categories', icon: FolderTree, perms: ['categories.manage'] },
    ],
  },
  {
    key: 'moderation',
    items: [
      { key: 'reports', to: '/admin/reports', icon: Flag, perms: ['reports.manage'] },
      { key: 'moderation', to: '/admin/moderation', icon: ShieldAlert, perms: ['moderation.manage'], match: (l) => l.pathname.startsWith('/admin/moderation') && !/type=(post|comment|offer)/.test(l.search) },
      { key: 'history', to: '/admin/audit?view=moderation', icon: Activity, perms: ['moderation.manage'], match: (l) => l.pathname === '/admin/audit' && l.search.includes('view=moderation') },
    ],
  },
];

/** The nav items this person may open. */
export const navFor = (user) =>
  NAV.map((g) => ({ ...g, items: g.items.filter((i) => i.perms.some((p) => user?.permissions?.includes(p))) })).filter((g) => g.items.length);

/** Where a staff member lands: the first screen they may open. */
export const firstScreen = (user) => navFor(user)[0]?.items[0]?.to ?? '/';

/** Breadcrumb + title for a path: [section key, item key] of the closest nav item. */
export function crumbFor(location) {
  for (const g of NAV) {
    for (const i of g.items) {
      if (i.match ? i.match(location) : i.end ? location.pathname === i.to : location.pathname === i.to || location.pathname.startsWith(`${i.to}/`)) {
        return { section: g.key, item: i.key, to: i.to, sub: location.pathname !== i.to.split('?')[0] };
      }
    }
  }
  return null;
}
