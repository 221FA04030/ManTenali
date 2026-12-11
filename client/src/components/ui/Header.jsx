import { Bell, ChevronLeft, LogIn, Menu, Mic, Search } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useMenu } from '../../app/MenuContext.jsx';
import { useAuth } from '../../features/auth/AuthContext.jsx';
import { cldUrl } from '../../lib/cloudinary.js';
import { cn } from '../../lib/cn.js';
import { usePageTitle } from '../../lib/usePageTitle.js';
import { useVoiceSearch } from '../../features/home/hooks/useVoiceSearch.js';
import { useToast } from './Toast.jsx';
import { Photo } from './Photo.jsx';
import { useInAdminShell } from './adminShell.js';
import { BrandMark } from './BrandMark.jsx';
import { canGoBackInApp } from '../../lib/useGoBack.js';
import { useUnreadNotifications } from '../../features/notifications/api.js';

const iconBtn =
  'flex min-h-tap min-w-tap items-center justify-center rounded-full transition-colors focus-visible:ring-white';

/** Profile photo or first initial when signed in; a log-in button otherwise. */
function AccountButton() {
  const { t } = useTranslation();
  const { user } = useAuth();
  if (!user) {
    return (
      <Link to="/login" className={roundBtn} aria-label={t('auth.login')}>
        <LogIn className="h-5 w-5" strokeWidth={1.9} aria-hidden="true" />
      </Link>
    );
  }
  return (
    <Link to="/profile" className={cn(roundBtn, 'overflow-hidden bg-primary-light p-0')} aria-label={t('header.profile', { name: user.name })}>
      {user.avatarUrl ? (
        <img src={cldUrl(user.avatarUrl, { w: 80, h: 80 })} alt="" className="h-full w-full object-cover" />
      ) : (
        <span aria-hidden="true" className="text-[15px] font-semibold text-primary">
          {user.name.trim().charAt(0).toUpperCase()}
        </span>
      )}
    </Link>
  );
}

/** Notifications bell with the unread count (signed in only). */
function NotificationsButton() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const unread = useUnreadNotifications();
  if (!user) return null;
  const n = unread.data ?? 0;
  return (
    <Link to="/notifications" className={cn(roundBtn, 'relative')} aria-label={n ? t('notifications.bellUnread', { count: n }) : t('notifications.title')}>
      <Bell className="h-5 w-5" strokeWidth={1.9} aria-hidden="true" />
      {n > 0 && (
        <span aria-hidden="true" className="absolute -right-0.5 -top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-red-600 px-1 text-[10.5px] font-bold leading-none text-white ring-2 ring-surface-soft">
          {n > 99 ? '99+' : n}
        </span>
      )}
    </Link>
  );
}

/** 40px round header button: white with a thin border, green icon. */
const roundBtn =
  'flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white text-primary ring-1 ring-line transition-colors hover:bg-primary-light active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary';

/**
 * The Home search bar: opens the search page; the microphone (only where the
 * browser has speech recognition) searches for what was said.
 */
function HomeSearchBar() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const toast = useToast();
  const voice = useVoiceSearch({
    lang: i18n.language === 'te' ? 'te-IN' : 'en-IN',
    onText: (q) => navigate(`/search?q=${encodeURIComponent(q)}`),
    onError: (kind) => toast.error(t(kind === 'denied' ? 'home.header.micDenied' : 'home.header.micFailed')),
  });
  return (
    <div className="relative mt-3 flex h-12 items-center rounded-input bg-white shadow-card ring-1 ring-line">
      <button
        type="button"
        onClick={() => navigate('/search')}
        aria-label={t('header.search')}
        className="flex h-full min-w-0 flex-1 items-center gap-2.5 rounded-input pl-4 pr-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        <Search className="h-5 w-5 shrink-0 text-primary" strokeWidth={2} aria-hidden="true" />
        <span className="truncate text-ui-body text-meta">{voice.listening ? t('home.header.listening') : t('home.header.searchPlaceholder')}</span>
      </button>
      {voice.supported && (
        <button
          type="button"
          onClick={voice.start}
          aria-label={t(voice.listening ? 'home.header.stopListening' : 'home.header.voiceSearch')}
          aria-pressed={voice.listening}
          className={cn(
            'mr-1.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
            voice.listening ? 'bg-primary text-white motion-safe:animate-pulse' : 'text-primary hover:bg-primary-light',
          )}
        >
          <Mic className="h-5 w-5" strokeWidth={2} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

/**
 * Home's compact header: menu, the ManaVignan mark and name with the area
 * selector under it, notices and account on the right; then the search bar.
 */
export function HomeHeader() {
  const { t } = useTranslation();
  usePageTitle(null);
  const { openMenu } = useMenu();
  return (
    <header className="bg-surface-soft px-4 pb-1 pt-[max(env(safe-area-inset-top),10px)] text-heading">
      <div className="flex items-center gap-2">
        <button
          type="button"
          className="-ml-2 flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-heading transition-colors hover:bg-primary-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          onClick={openMenu}
          aria-label={t('menu.open')}
        >
          <Menu className="h-6 w-6" strokeWidth={1.9} aria-hidden="true" />
        </button>
        <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary text-white">
          <BrandMark className="h-5 w-5" />
        </span>
        <div className="flex min-w-0 flex-1 flex-col">
          <h1 className="truncate font-display text-[20px] font-bold leading-tight tracking-[-0.02em] text-primary-dark">{t('app.name')}</h1>
        </div>
        <NotificationsButton />
        <AccountButton />
      </div>
      <HomeSearchBar />
    </header>
  );
}

/** Sub-page header. `variant="mint"` is the Explore style; default is compact green. */
export function PageHeader({ title, subtitle, back = true, variant = 'green', actions }) {
  const { t } = useTranslation();
  usePageTitle(typeof title === 'string' ? title : null);
  const navigate = useNavigate();
  const mint = variant === 'mint';
  const goBack = () => (canGoBackInApp() ? navigate(-1) : navigate('/'));
  const inConsole = useInAdminShell();
  if (inConsole) {
    // Inside the admin console the console header carries navigation; the page just names itself.
    return (
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-display text-[22px] font-bold leading-tight tracking-[-0.01em] text-heading">{title}</h1>
          {subtitle && <p className="mt-0.5 text-[13.5px] text-meta">{subtitle}</p>}
        </div>
        {actions && <div className="flex items-center gap-2">{actions}</div>}
      </div>
    );
  }
  return (
    <header
      className={cn(
        'sticky top-0 z-30 pt-[max(env(safe-area-inset-top),8px)]',
        // Inner pages: a white bar with a hairline and the serif title (no green slab).
        mint ? 'bg-explore-mint' : 'border-b border-line bg-white/95 text-heading backdrop-blur supports-[backdrop-filter]:bg-white/85',
      )}
    >
      <div className={cn('mx-auto flex max-w-app items-center gap-1 px-2 md:max-w-shell', mint ? 'min-h-[88px] py-3' : 'min-h-[56px]')}>
        {back ? (
          <button
            type="button"
            onClick={goBack}
            aria-label={t('nav.back')}
            className={cn(
              iconBtn,
              mint ? 'h-12 w-12 bg-white/80 text-brand-800 shadow-card hover:bg-white' : 'text-primary-dark hover:bg-primary-light',
            )}
          >
            <ChevronLeft className="h-6 w-6" aria-hidden="true" />
          </button>
        ) : (
          <span className="w-11" />
        )}
        <div className={cn('flex min-w-0 flex-1 flex-col', mint ? 'items-center text-center' : '')}>
          <h1 className={cn('font-display font-bold', mint ? 'truncate text-2xl text-ink' : 'line-clamp-2 text-[19px] leading-tight')}>{title}</h1>
          {subtitle && <p className={cn('text-sm', mint ? 'text-ink' : 'line-clamp-1 text-[12.5px] text-meta')}>{subtitle}</p>}
        </div>
        <div className="flex min-w-11 items-center justify-end gap-1">{actions}</div>
      </div>
    </header>
  );
}

/**
 * Compact top for listing screens: white, no green block. A small back button
 * and the feature name as a modest heading, then whatever controls the screen
 * needs (location). Keeps the status-bar / safe-area spacing.
 */
/**
 * In-page search for a feature list ("Search hotels, lodges..."). Sends the
 * words after a short pause (or on Enter), never once per keystroke.
 */
const bandBtn =
  'flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-black/35 text-white backdrop-blur-sm transition-colors hover:bg-black/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white';

/**
 * A feature's landing header as a photograph of the thing itself (a Tenali
 * hospital, a newspaper reader, a mechanic at work): the title in the headline
 * serif over a dark fade, back on the left, the page's own buttons on the
 * right. A fixed height, so nothing moves while the photo loads.
 */
export function PhotoBand({ photo, title, subtitle, onBack, actions, children }) {
  const { t } = useTranslation();
  return (
    <div className="relative isolate h-[clamp(9.5rem,40vw,12.5rem)] overflow-hidden bg-primary-dark text-white">
      <Photo name={photo} eager sizes="100vw" className="absolute inset-0 -z-10 h-full w-full" />
      <div aria-hidden="true" className="absolute inset-0 -z-10 bg-gradient-to-t from-black/75 via-black/25 to-black/30" />
      <div className="page-wide flex h-full flex-col justify-between px-3 pb-3.5 pt-[max(env(safe-area-inset-top),10px)]">
        <div className="flex items-center gap-2">
          {onBack && (
            <button type="button" onClick={onBack} aria-label={t('nav.back')} className={bandBtn}>
              <ChevronLeft className="h-6 w-6" aria-hidden="true" />
            </button>
          )}
          <div className="flex-1" />
          {actions}
          {children}
        </div>
        <div className="px-1">
          <h1 className="font-display text-[26px] font-bold leading-[1.1] tracking-[-0.01em] [text-shadow:0_1px_12px_rgba(0,0,0,0.35)]">{title}</h1>
          {subtitle && <p className="mt-1 text-[13.5px] leading-snug text-white/85">{subtitle}</p>}
        </div>
      </div>
    </div>
  );
}

export function ListSearch({ value = '', placeholder, onSearch, label }) {
  const [text, setText] = useState(value);
  const last = useRef(value);
  useEffect(() => {
    setText(value);
    last.current = value;
  }, [value]);
  useEffect(() => {
    const v = text.trim();
    if (v === last.current) return undefined;
    const timer = setTimeout(() => {
      last.current = v;
      onSearch(v);
    }, 400);
    return () => clearTimeout(timer);
  }, [text, onSearch]);
  return (
    <form
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        last.current = text.trim();
        onSearch(text.trim());
      }}
      className="relative flex items-center"
    >
      <Search className="pointer-events-none absolute left-3.5 h-[18px] w-[18px] text-meta" aria-hidden="true" />
      <input
        type="search"
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={placeholder}
        aria-label={label ?? placeholder}
        enterKeyHint="search"
        maxLength={100}
        className="h-10 w-full rounded-input border border-line bg-surface-soft pl-10 pr-4 text-[14px] text-heading placeholder:text-meta focus:border-primary focus:bg-white focus:outline-none focus:ring-2 focus:ring-primary/20"
      />
    </form>
  );
}

/**
 * The one header for every feature list (Hotels, Services, Events,
 * Marketplace...): back, title and a short subtitle, a search icon (to the
 * feature's own search when given), then the page's controls (in-page search,
 * location). White, same height everywhere, safe-area aware.
 */
export function ListHeader({ title, subtitle, children, searchTo = '/search', actions, photo }) {
  const { t } = useTranslation();
  usePageTitle(typeof title === 'string' ? title : null);
  const navigate = useNavigate();
  const goBack = () => (canGoBackInApp() ? navigate(-1) : navigate('/'));
  const btn =
    'flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-primary-dark transition-colors hover:bg-primary-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary';
  if (photo) {
    return (
      <header className="bg-white">
        <PhotoBand photo={photo} title={title} subtitle={subtitle} onBack={goBack} actions={actions}>
          {searchTo && (
            <button type="button" onClick={() => navigate(searchTo)} aria-label={t('header.search')} className={bandBtn}>
              <Search className="h-5 w-5" aria-hidden="true" />
            </button>
          )}
        </PhotoBand>
        {children && <div className="page-wide flex flex-col gap-2 border-b border-line px-4 pb-2.5 pt-3">{children}</div>}
      </header>
    );
  }
  return (
    <header className="border-b border-line bg-white pt-[max(env(safe-area-inset-top),6px)]">
      <div className="page-wide flex items-center gap-1 px-2 py-1">
        <button type="button" onClick={goBack} aria-label={t('nav.back')} className={btn}>
          <ChevronLeft className="h-6 w-6" aria-hidden="true" />
        </button>
        <div className="min-w-0 flex-1">
          <h1 className="truncate font-display text-[19px] font-bold leading-tight text-heading">{title}</h1>
          {subtitle && <p className="truncate text-[12.5px] leading-snug text-meta">{subtitle}</p>}
        </div>
        {actions}
        {searchTo && (
          <button type="button" onClick={() => navigate(searchTo)} aria-label={t('header.search')} className={btn}>
            <Search className="h-5 w-5" aria-hidden="true" />
          </button>
        )}
      </div>
      {children && <div className="page-wide flex flex-col gap-2 px-4 pb-2.5 pt-0.5">{children}</div>}
    </header>
  );
}
