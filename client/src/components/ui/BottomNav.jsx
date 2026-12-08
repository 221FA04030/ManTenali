import { NavLink } from 'react-router-dom';
import { Compass, House, Plus, User, Users } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '../../lib/cn.js';

const ITEMS = [
  { to: '/', key: 'home', icon: House, end: true },
  { to: '/discover', key: 'discover', icon: Compass },
  { to: '/suggest', key: 'post', icon: Plus, center: true },
  { to: '/community', key: 'community', icon: Users },
  { to: '/profile', key: 'profile', icon: User },
];

/** Label size: 12px on most phones, a touch smaller on narrow ones so five labels always fit. */
const label = 'text-[clamp(0.6875rem,2.9vw,0.75rem)] leading-tight';

/**
 * Floating bottom navigation: a white pill above the bottom edge (and the
 * phone's home indicator) with Home, Discover, Post, Community and Profile. The
 * active item sits on a pale green pill with green icon and text; the rest are
 * muted grey. Post is a round green button in the middle.
 */
export function BottomNav() {
  const { t } = useTranslation();
  return (
    <nav
      aria-label={t('nav.main')}
      className="pointer-events-none fixed inset-x-0 bottom-0 z-40 mx-auto max-w-app px-3 pb-[max(env(safe-area-inset-bottom),0.75rem)]"
    >
      <ul className="pointer-events-auto grid h-16 grid-cols-5 items-center rounded-full bg-white px-1.5 shadow-float ring-1 ring-line">
        {ITEMS.map(({ to, key, icon: Icon, end, center }) => (
          <li key={key} className="flex h-full min-w-0 items-center justify-center">
            {center ? (
              <NavLink
                to={to}
                aria-label={t(`nav.${key}`)}
                className={({ isActive }) =>
                  cn(
                    'flex h-11 w-11 items-center justify-center rounded-full text-white shadow-[0_4px_12px_rgb(var(--mt-green-dark)/0.3)] transition-transform active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2',
                    isActive ? 'bg-primary-dark' : 'bg-primary',
                  )
                }
              >
                <Icon className="h-6 w-6" strokeWidth={2.4} aria-hidden="true" />
              </NavLink>
            ) : (
              <NavLink
                to={to}
                end={end}
                className={({ isActive }) =>
                  cn(
                    'flex h-[52px] w-full max-w-[4.75rem] flex-col items-center justify-center gap-0.5 rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
                    isActive ? 'bg-primary-light text-primary' : 'text-meta hover:text-primary',
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    <Icon className="h-[22px] w-[22px]" strokeWidth={isActive ? 2.2 : 1.8} aria-hidden="true" />
                    <span className={cn(label, isActive ? 'font-semibold' : 'font-medium')}>{t(`nav.${key}`)}</span>
                  </>
                )}
              </NavLink>
            )}
          </li>
        ))}
      </ul>
    </nav>
  );
}
