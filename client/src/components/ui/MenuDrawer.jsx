import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  BedDouble,
  Bookmark,
  CalendarDays,
  CalendarPlus,
  ChevronRight,
  HeartPulse,
  House,
  Info,
  LifeBuoy,
  LogIn,
  LogOut,
  Megaphone,
  Newspaper,
  Plus,
  Settings,
  ShieldCheck,
  Star,
  Store,
  Tag,
  TicketPercent,
  Users,
  UtensilsCrossed,
  Wrench,
  X,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useMenu } from '../../app/MenuContext.jsx';
import { useAuth } from '../../features/auth/AuthContext.jsx';
import { authApi } from '../../features/auth/api.js';
import { useBusinessCategoryLink } from '../../features/categories/api.js';
import { LANGUAGES } from '../../app/i18n.js';
import { cldUrl } from '../../lib/cloudinary.js';
import { cn } from '../../lib/cn.js';
import { isStaff } from '../../features/auth/access.js';

const ANIMATION_MS = 200;

/**
 * Is `to` the page being shown? Paths match exactly (or as a parent section
 * when `section` is set); query parameters in `to` must match too, so
 * "Services" (/businesses?kind=service) and "Health" (/businesses?categoryId=…)
 * are told apart.
 */
function isCurrent(location, to, section) {
  const [path, query] = to.split('?');
  const pathOk = section ? location.pathname === path || location.pathname.startsWith(`${path}/`) : location.pathname === path;
  if (!pathOk) return false;
  if (!query) return section || !location.search || path !== '/businesses';
  const here = new URLSearchParams(location.search);
  return [...new URLSearchParams(query)].every(([k, v]) => here.get(k) === v);
}

function Item({ to, icon: Icon, label, section = false, onNavigate }) {
  const location = useLocation();
  const active = isCurrent(location, to, section);
  return (
    <li>
      <Link
        to={to}
        onClick={onNavigate}
        aria-current={active ? 'page' : undefined}
        className={cn(
          'relative flex min-h-[44px] items-center gap-3 rounded-control px-3 text-[14.5px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary',
          active ? 'bg-sky-100 font-semibold text-secondary-text' : 'font-medium text-heading hover:bg-gray-50',
        )}
      >
        {active && <span aria-hidden="true" className="absolute inset-y-2.5 left-0 w-[3px] rounded-r bg-secondary" />}
        <Icon className={cn('h-[18px] w-[18px] shrink-0', active ? 'text-secondary-text' : 'text-meta')} strokeWidth={1.9} aria-hidden="true" />
        <span className="truncate">{label}</span>
      </Link>
    </li>
  );
}

function Group({ label, children }) {
  return (
    <section aria-label={label} className="border-t border-line px-3 py-3 first:border-t-0">
      <p className="px-3 pb-1.5 text-[13px] font-semibold text-meta">{label}</p>
      <ul className="flex flex-col gap-0.5">{children}</ul>
    </section>
  );
}

function Avatar({ user }) {
  if (user.avatarUrl) return <img src={cldUrl(user.avatarUrl, { w: 96, h: 96 })} alt="" className="h-11 w-11 shrink-0 rounded-full object-cover" />;
  const initials = user.name
    .split(/\s+/)
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
  return (
    <span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-sky-100 text-[15px] font-bold text-secondary-text">
      {initials}
    </span>
  );
}

/**
 * The ☰ drawer: who is signed in, the town's sections, the person's own
 * things, language, help and log out. Every entry opens a page that exists.
 * Slides in from the left; closes on a link, the ✕, a tap outside, Escape or
 * any navigation; the page behind does not scroll while it is open.
 */
export function MenuDrawer() {
  const { t, i18n } = useTranslation();
  const { open, closeMenu } = useMenu();
  const { user, logout, setSessionUser } = useAuth();
  const location = useLocation();
  const healthLink = useBusinessCategoryLink()('health-medical');
  const panelRef = useRef(null);
  const [mounted, setMounted] = useState(open);
  const [shown, setShown] = useState(false);

  // Mount, then slide in; on close, slide out, then unmount.
  useEffect(() => {
    if (open) {
      setMounted(true);
      const id = requestAnimationFrame(() => setShown(true));
      return () => cancelAnimationFrame(id);
    }
    setShown(false);
    const id = setTimeout(() => setMounted(false), ANIMATION_MS);
    return () => clearTimeout(id);
  }, [open]);

  // Escape closes; focus moves into the drawer and back to where it was.
  useEffect(() => {
    if (!open) return undefined;
    const previous = document.activeElement;
    panelRef.current?.focus();
    const onKey = (e) => e.key === 'Escape' && closeMenu();
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      if (previous instanceof HTMLElement) previous.focus();
    };
  }, [open, closeMenu]);

  // The page behind stays put while the drawer is open.
  useEffect(() => {
    if (!open) return undefined;
    const { overflow } = document.body.style;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = overflow;
    };
  }, [open]);

  // Any navigation (links, back button) closes it.
  useEffect(() => {
    closeMenu();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname, location.search]);

  const changeLanguage = (lng) => {
    i18n.changeLanguage(lng);
    // Remember the choice on the account too, so it follows the user across devices.
    if (user && user.language !== lng) {
      authApi.updateMe({ language: lng }).then(setSessionUser).catch(() => {});
    }
  };

  if (!mounted) return null;
  const nav = (to, icon, label, section) => <Item key={to} to={to} icon={icon} label={label} section={section} onNavigate={closeMenu} />;

  return (
    <div className="fixed inset-0 z-50">
      <button
        type="button"
        tabIndex={-1}
        aria-label={t('menu.close')}
        onClick={closeMenu}
        className={cn('absolute inset-0 bg-ink/30 transition-opacity duration-200', shown ? 'opacity-100' : 'opacity-0')}
      />
      <aside
        ref={panelRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={t('menu.title')}
        className={cn(
          'absolute inset-y-0 left-0 flex w-[86%] max-w-[320px] flex-col bg-white shadow-lift outline-none transition-transform duration-200 ease-out motion-reduce:transition-none',
          shown ? 'translate-x-0' : '-translate-x-full',
        )}
      >
        {/* Who is signed in. */}
        <div className="flex items-center gap-3 border-b border-line px-4 pb-4 pt-[max(env(safe-area-inset-top),16px)]">
          {user ? (
            <>
              <Avatar user={user} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[15.5px] font-semibold leading-tight text-heading">{user.name}</p>
                {user.email && <p className="truncate text-[12.5px] text-meta">{user.email}</p>}
                <Link to="/profile" onClick={closeMenu} className="-my-1.5 inline-flex min-h-[36px] items-center gap-0.5 text-[12.5px] font-semibold text-secondary-text hover:underline">
                  {t('menu.editProfile')}
                  <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
            </>
          ) : (
            <Link
              to="/login"
              onClick={closeMenu}
              className="flex min-h-[44px] flex-1 items-center gap-2 rounded-control bg-secondary-text px-3 text-[14.5px] font-semibold text-white"
            >
              <LogIn className="h-[18px] w-[18px]" aria-hidden="true" />
              {t('menu.login')}
            </Link>
          )}
          <button
            type="button"
            onClick={closeMenu}
            aria-label={t('menu.close')}
            className="flex h-10 w-10 shrink-0 items-center justify-center self-start rounded-full text-meta hover:bg-gray-100 hover:text-heading"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <nav aria-label={t('menu.title')} className="flex-1 overflow-y-auto overscroll-contain">
          <Group label={t('menu.sections.browse')}>
            {nav('/', House, t('menu.items.home'))}
            {nav('/marketplace', Tag, t('menu.items.classifieds'), true)}
            {nav('/hostels-rents', BedDouble, t('menu.items.hostelsRents'), true)}
            {nav('/food', UtensilsCrossed, t('menu.items.food'), true)}
            {nav('/community', Users, t('menu.items.community'), true)}
            {nav('/news', Newspaper, t('menu.items.news'), true)}
            {nav('/businesses?kind=service', Wrench, t('menu.items.services'))}
            {nav('/offers', TicketPercent, t('menu.items.offers'), true)}
            {healthLink.to && nav(healthLink.to, HeartPulse, t('menu.items.health'))}
            {nav('/events', CalendarDays, t('menu.items.events'))}
          </Group>

          {user && (
            <Group label={t('menu.sections.yours')}>
              {nav('/saved', Bookmark, t('menu.items.saved'))}
              {nav('/marketplace/my-listings', Megaphone, t('menu.items.myAds'))}
              {nav('/manage', Store, t('menu.items.myServices'))}
              {nav('/events/submissions', CalendarPlus, t('menu.items.myEvents'))}
              {nav('/profile/reviews', Star, t('menu.items.myReviews'))}
              {nav('/manage/new', Plus, t('menu.items.addBusiness'))}
            </Group>
          )}

          <Group label={t('menu.sections.more')}>
            {user && nav('/profile', Settings, t('menu.items.settings'))}
            {nav('/suggest', LifeBuoy, t('menu.items.help'))}
            {nav('/about', Info, t('menu.items.about'))}
            {isStaff(user) && nav('/admin', ShieldCheck, t('menu.admin'))}
          </Group>
        </nav>

        {/* Language and log out, always in reach at the bottom. */}
        <div className="border-t border-line px-4 pb-[max(env(safe-area-inset-bottom),12px)] pt-3">
          <fieldset>
            <legend className="sr-only">{t('menu.language')}</legend>
            <div className="grid grid-cols-2 gap-1 rounded-control bg-gray-100 p-1">
              {LANGUAGES.map((lng) => {
                const active = i18n.resolvedLanguage === lng;
                return (
                  <button
                    key={lng}
                    type="button"
                    lang={lng}
                    aria-pressed={active}
                    onClick={() => changeLanguage(lng)}
                    className={cn(
                      'h-9 rounded-[8px] text-[13.5px] font-semibold transition-colors',
                      active ? 'bg-white text-secondary-text shadow-card' : 'text-meta hover:text-heading',
                    )}
                  >
                    {lng === 'en' ? t('common.english') : t('common.telugu')}
                  </button>
                );
              })}
            </div>
          </fieldset>
          {user && (
            <button
              type="button"
              onClick={async () => {
                closeMenu();
                await logout();
              }}
              className="mt-2 flex min-h-[44px] w-full items-center gap-3 rounded-control px-3 text-[14.5px] font-medium text-[rgb(var(--mt-error))] transition-colors hover:bg-red-50"
            >
              <LogOut className="h-[18px] w-[18px]" strokeWidth={1.9} aria-hidden="true" />
              {t('menu.logout')}
            </button>
          )}
        </div>
      </aside>
    </div>
  );
}
