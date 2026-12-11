import { Suspense, useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Bell, ChevronRight, ExternalLink, LogOut, Menu, PanelLeftClose, PanelLeftOpen, Search, X } from 'lucide-react';
import { cn } from '../../../lib/cn.js';
import { useAuth } from '../../auth/AuthContext.jsx';
import { can, isStaff } from '../../auth/access.js';
import { AdminShellContext } from '../../../components/ui/adminShell.js';
import { PageLoader } from '../../../components/ui/GreenAppleLoader.jsx';
import { EmptyState } from '../../../components/ui/EmptyState.jsx';
import { ErrorBoundary } from '../../../app/ErrorBoundary.jsx';
import { usePageTitle } from '../../../lib/usePageTitle.js';
import { crumbFor, navFor } from './nav.js';
import { useOverview } from './api.js';
import { BrandMark } from '../../../components/ui/BrandMark.jsx';
import { useCloseOnSystemBack } from '../../../lib/systemBack.js';

const COLLAPSE_KEY = 'mt.admin.collapsed';

/** Closes a popover on outside click or Escape. */
function usePopover() {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const down = (e) => ref.current && !ref.current.contains(e.target) && setOpen(false);
    const key = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', down);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('mousedown', down);
      document.removeEventListener('keydown', key);
    };
  }, [open]);
  return { open, setOpen, ref };
}

function Sidebar({ collapsed, onNavigate }) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const location = useLocation();
  const groups = navFor(user);
  return (
    <nav aria-label={t('console.navLabel')} className="flex h-full flex-col bg-[#172554] text-[#C7D2EE]">
      <div className={cn('flex h-14 shrink-0 items-center gap-2.5 border-b border-white/[0.06]', collapsed ? 'justify-center px-2' : 'px-4')}>
        <span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary text-white">
          <BrandMark className="h-[18px] w-[18px]" />
        </span>
        {!collapsed && (
          <div className="min-w-0 leading-tight">
            <p className="truncate font-display text-[15px] font-bold text-white">{t('app.name')}</p>
            <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-[#9AA9D6]">{t('console.badge')}</p>
          </div>
        )}
      </div>
      <div className="flex-1 overflow-y-auto px-2 py-3">
        {groups.map((g) => (
          <div key={g.key} className="mb-4">
            {!collapsed ? (
              <p className="px-2.5 pb-1.5 text-[11px] font-semibold uppercase tracking-[0.1em] text-[#8494C6]">{t(`console.groups.${g.key}`)}</p>
            ) : (
              <div className="mx-3 mb-2 h-px bg-white/[0.06]" />
            )}
            <ul className="flex flex-col gap-0.5">
              {g.items.map((i) => {
                const active = i.match ? i.match(location) : i.end ? location.pathname === i.to.split('?')[0] && !location.search.includes('status=blocked') : location.pathname.startsWith(i.to);
                const Icon = i.icon;
                return (
                  <li key={i.key}>
                    <NavLink
                      to={i.to}
                      end={i.end}
                      onClick={onNavigate}
                      title={collapsed ? t(`console.nav.${i.key}`) : undefined}
                      aria-current={active ? 'page' : undefined}
                      className={cn(
                        'relative flex h-9 items-center gap-2.5 rounded-md text-[13.5px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B3A8F2]',
                        collapsed ? 'justify-center px-0' : 'px-2.5',
                        active ? 'bg-white/[0.09] text-white' : 'hover:bg-white/[0.05] hover:text-white',
                      )}
                    >
                      {active && <span aria-hidden="true" className="absolute inset-y-2 left-0 w-[3px] rounded-r bg-[#B3A8F2]" />}
                      <Icon className="h-[17px] w-[17px] shrink-0" strokeWidth={1.9} aria-hidden="true" />
                      {!collapsed && <span className="truncate">{t(`console.nav.${i.key}`)}</span>}
                    </NavLink>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
      <div className="border-t border-white/[0.06] p-2">
        <Link
          to="/"
          onClick={onNavigate}
          title={collapsed ? t('console.backToApp') : undefined}
          className={cn('flex h-9 items-center gap-2.5 rounded-md text-[13px] text-[#AAB7DE] hover:bg-white/[0.05] hover:text-white', collapsed ? 'justify-center' : 'px-2.5')}
        >
          <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" />
          {!collapsed && t('console.backToApp')}
        </Link>
      </div>
    </nav>
  );
}

/** Work waiting for this person, from the dashboard counts (only what they may act on). */
function Notifications() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const pop = usePopover();
  const overview = useOverview(30, can(user, 'dashboard.view'));
  const q = overview.data?.queues;
  const items = q
    ? [
        { key: 'reports', n: q.reportsOpen, to: '/admin/reports', perm: 'reports.manage' },
        { key: 'listings', n: q.listingsPending, to: '/admin/marketplace', perm: 'marketplace.manage' },
        { key: 'events', n: q.eventsPending, to: '/admin/event-submissions', perm: 'events.manage' },
        { key: 'businesses', n: q.businessesPending, to: '/admin/submissions', perm: 'businesses.manage' },
      ].filter((i) => i.n !== null && i.n !== undefined && can(user, i.perm))
    : [];
  const total = items.reduce((s, i) => s + i.n, 0);
  return (
    <div ref={pop.ref} className="relative">
      <button
        type="button"
        onClick={() => pop.setOpen((o) => !o)}
        aria-expanded={pop.open}
        aria-label={total ? t('console.notifications.labelCount', { count: total }) : t('console.notifications.label')}
        className="relative flex h-9 w-9 items-center justify-center rounded-md text-meta hover:bg-gray-100 hover:text-heading focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        <Bell className="h-[18px] w-[18px]" aria-hidden="true" />
        {total > 0 && (
          <span aria-hidden="true" className="absolute right-1 top-1 min-w-[16px] rounded-full bg-[rgb(var(--mt-error))] px-1 text-center text-[11px] font-bold leading-4 text-white">
            {total > 99 ? '99+' : total}
          </span>
        )}
      </button>
      {pop.open && (
        <div className="absolute right-0 top-11 z-50 w-72 rounded-lg bg-white p-1.5 shadow-[0_12px_32px_-8px_rgb(var(--mt-text)/0.25)] ring-1 ring-line">
          <p className="px-2.5 pb-1 pt-1.5 text-[12px] font-semibold uppercase tracking-[0.08em] text-meta">{t('console.notifications.title')}</p>
          {items.length === 0 || total === 0 ? (
            <p className="px-2.5 py-3 text-[13.5px] text-meta">{t('console.notifications.none')}</p>
          ) : (
            items
              .filter((i) => i.n > 0)
              .map((i) => (
                <Link key={i.key} to={i.to} onClick={() => pop.setOpen(false)} className="flex items-center justify-between rounded-md px-2.5 py-2 text-[13.5px] text-heading hover:bg-gray-50">
                  {t(`console.notifications.${i.key}`)}
                  <span className="rounded-full bg-primary-light px-2 text-[12px] font-semibold text-primary">{i.n}</span>
                </Link>
              ))
          )}
        </div>
      )}
    </div>
  );
}

function ProfileMenu() {
  const { t } = useTranslation();
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const pop = usePopover();
  const initial = user?.name?.trim()[0]?.toUpperCase() ?? '?';
  return (
    <div ref={pop.ref} className="relative">
      <button
        type="button"
        onClick={() => pop.setOpen((o) => !o)}
        aria-expanded={pop.open}
        aria-label={t('console.profile.label', { name: user?.name })}
        className="flex h-9 items-center gap-2 rounded-md pl-1 pr-2 hover:bg-gray-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        <span aria-hidden="true" className="flex h-7 w-7 items-center justify-center rounded-full bg-primary text-[13px] font-semibold text-white">
          {initial}
        </span>
        <span className="hidden text-left leading-tight md:block">
          <span className="block max-w-[10rem] truncate text-[13px] font-semibold text-heading">{user?.name}</span>
          <span className="block text-[11.5px] text-meta">{user?.roleName}</span>
        </span>
      </button>
      {pop.open && (
        <div className="absolute right-0 top-11 z-50 w-60 rounded-lg bg-white p-1.5 shadow-[0_12px_32px_-8px_rgb(var(--mt-text)/0.25)] ring-1 ring-line">
          <div className="border-b border-line px-2.5 pb-2 pt-1.5">
            <p className="truncate text-[13.5px] font-semibold text-heading">{user?.name}</p>
            <p className="truncate text-[12.5px] text-meta">{user?.email}</p>
            <p className="mt-1 inline-block rounded bg-primary-light px-1.5 text-[11.5px] font-semibold text-primary">{user?.roleName}</p>
          </div>
          <Link to="/" className="mt-1 flex items-center gap-2 rounded-md px-2.5 py-2 text-[13.5px] text-heading hover:bg-gray-50">
            <ExternalLink className="h-4 w-4 text-meta" aria-hidden="true" />
            {t('console.backToApp')}
          </Link>
          <button
            type="button"
            onClick={async () => {
              pop.setOpen(false);
              if (await logout()) navigate('/login', { replace: true });
            }}
            className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-[13.5px] text-heading hover:bg-gray-50"
          >
            <LogOut className="h-4 w-4 text-meta" aria-hidden="true" />
            {t('menu.logout')}
          </button>
        </div>
      )}
    </div>
  );
}

function UserSearch() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  return (
    <form
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        if (q.trim()) navigate(`/admin/users?q=${encodeURIComponent(q.trim())}`);
      }}
      className="relative hidden sm:block"
    >
      <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-meta" aria-hidden="true" />
      <input
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder={t('console.searchUsers')}
        aria-label={t('console.searchUsers')}
        className="h-9 w-56 rounded-md border border-line bg-gray-50 pl-8 pr-3 text-[13.5px] text-heading placeholder:text-meta focus:border-primary focus:bg-white focus:outline-none focus:ring-2 focus:ring-primary/20 lg:w-72"
      />
    </form>
  );
}

/**
 * The admin console frame: its own layout, apart from the app's. Sidebar
 * (collapsible on wide screens, a drawer on phones), a header with the page's
 * place in the console, user search, work waiting, and the profile menu.
 * Who sees what comes from the permissions the server sent; the server checks
 * them again on every request.
 */
export function AdminShell() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const location = useLocation();
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(COLLAPSE_KEY) === '1');
  const [drawer, setDrawer] = useState(false);
  useCloseOnSystemBack(drawer, () => setDrawer(false));
  const crumb = crumbFor(location);
  usePageTitle(crumb ? `${t(`console.nav.${crumb.item}`)} · ${t('console.badge')}` : t('console.badge'));

  useEffect(() => setDrawer(false), [location.pathname, location.search]);
  useEffect(() => localStorage.setItem(COLLAPSE_KEY, collapsed ? '1' : '0'), [collapsed]);

  if (!isStaff(user)) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-surface-soft p-6">
        <EmptyState title={t('auth.forbiddenTitle')} body={t('errors.FORBIDDEN')} action={<Link to="/" className="font-semibold text-primary">{t('console.backToApp')}</Link>} />
      </div>
    );
  }

  return (
    <AdminShellContext.Provider value>
      <div className="flex min-h-dvh bg-[#F5F7FC]">
        {/* Wide screens: fixed sidebar. */}
        <aside className={cn('sticky top-0 hidden h-dvh shrink-0 transition-[width] duration-200 lg:block', collapsed ? 'w-[64px]' : 'w-[248px]')}>
          <Sidebar collapsed={collapsed} />
        </aside>
        {/* Phones and tablets: a drawer. */}
        {drawer && (
          <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label={t('console.navLabel')}>
            <button type="button" aria-label={t('menu.close')} className="absolute inset-0 bg-black/40" onClick={() => setDrawer(false)} />
            <div className="absolute inset-y-0 left-0 w-[272px] max-w-[85vw] shadow-xl">
              <Sidebar collapsed={false} onNavigate={() => setDrawer(false)} />
              <button type="button" onClick={() => setDrawer(false)} aria-label={t('menu.close')} className="absolute right-2 top-3 flex h-8 w-8 items-center justify-center rounded-md text-white/70 hover:bg-white/10">
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-40 flex h-14 items-center gap-2 border-b border-line bg-white/95 px-3 backdrop-blur sm:px-5">
            <button type="button" onClick={() => setDrawer(true)} aria-label={t('menu.open')} className="flex h-9 w-9 items-center justify-center rounded-md text-heading hover:bg-gray-100 lg:hidden">
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setCollapsed((c) => !c)}
              aria-label={collapsed ? t('console.expand') : t('console.collapse')}
              className="hidden h-9 w-9 items-center justify-center rounded-md text-meta hover:bg-gray-100 hover:text-heading lg:flex"
            >
              {collapsed ? <PanelLeftOpen className="h-[18px] w-[18px]" aria-hidden="true" /> : <PanelLeftClose className="h-[18px] w-[18px]" aria-hidden="true" />}
            </button>
            <nav aria-label={t('console.breadcrumb')} className="min-w-0 flex-1">
              <ol className="flex min-w-0 items-center gap-1 text-[13px] text-meta">
                <li className="hidden sm:block">{t('console.badge')}</li>
                {crumb && (
                  <>
                    <li aria-hidden="true" className="hidden sm:block">
                      <ChevronRight className="h-3.5 w-3.5" />
                    </li>
                    <li className="hidden sm:block">{t(`console.groups.${crumb.section}`)}</li>
                    <li aria-hidden="true" className="hidden sm:block">
                      <ChevronRight className="h-3.5 w-3.5" />
                    </li>
                    <li className="truncate font-semibold text-heading">
                      {crumb.sub ? <Link to={crumb.to} className="hover:underline">{t(`console.nav.${crumb.item}`)}</Link> : t(`console.nav.${crumb.item}`)}
                    </li>
                  </>
                )}
              </ol>
            </nav>
            {can(user, 'users.view') && <UserSearch />}
            <Notifications />
            <ProfileMenu />
          </header>
          <main className="admin-main mx-auto w-full max-w-[1280px] flex-1 px-3 py-5 sm:px-6 sm:py-6">
            <ErrorBoundary>
              <Suspense fallback={<PageLoader />}>
                <Outlet />
              </Suspense>
            </ErrorBoundary>
          </main>
        </div>
      </div>
    </AdminShellContext.Provider>
  );
}
