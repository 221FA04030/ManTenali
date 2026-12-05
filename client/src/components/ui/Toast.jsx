import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CircleAlert, CircleCheck, Info, TriangleAlert, X } from 'lucide-react';
import { cn } from '../../lib/cn.js';

const ToastContext = createContext(null);

/** How long each kind stays (ms). Errors and warnings stay longer so they can be read. */
export const TOAST_DURATION = Object.freeze({ success: 3000, info: 3000, warning: 5000, error: 5000 });
/** At most this many toasts at once; the oldest goes first. */
const MAX_TOASTS = 3;
/** Length of the leave animation (instant with reduced motion, see styles/index.css). */
const LEAVE_MS = 160;

/** Soft tinted card, small round icon badge, per type. */
const LOOK = {
  success: { icon: CircleCheck, card: 'bg-[#F2F7F5] ring-[#CFE3DC]', badge: 'bg-primary text-white' },
  error: { icon: CircleAlert, card: 'bg-[#FDF3F2] ring-[#F3D3CF]', badge: 'bg-red-600 text-white' },
  warning: { icon: TriangleAlert, card: 'bg-[#FFF8EC] ring-[#F3E0BC]', badge: 'bg-amber-500 text-white' },
  info: { icon: Info, card: 'bg-white ring-line', badge: 'bg-primary-light text-primary-dark' },
};
// Errors and warnings are announced at once; the rest politely.
const URGENT = new Set(['error', 'warning']);

/** toast.success('Saved') or toast.success('Post published!', { description: '...' }) or toast.success({ title, description }). */
function normalise(input, options = {}) {
  if (input && typeof input === 'object') return { title: input.title, description: input.description, ...options };
  return { title: input, ...options };
}

/**
 * App-wide toasts: `const toast = useToast(); toast.success('Post published!', { description })`.
 * Types: success, error, warning, info; a short title and an optional one-line
 * description. Phones: just above the bottom navigation; wide screens: top
 * right. Only the cards take taps. Success and info go after 3 s, errors and
 * warnings after 5 s; every toast can be dismissed. The same toast shown again
 * while it is on screen restarts its timer instead of stacking a copy.
 * Callers show a success toast only after the server confirmed the action.
 */
export function ToastProvider({ children }) {
  const { t } = useTranslation();
  const [toasts, setToasts] = useState([]);
  const idRef = useRef(0);
  const timers = useRef(new Map());
  const live = useRef([]); // mirror of `toasts` for de-duplication inside callbacks

  const commit = (next) => {
    live.current = next;
    setToasts(next);
  };
  const clearTimer = (id) => {
    clearTimeout(timers.current.get(id));
    timers.current.delete(id);
  };

  const remove = useCallback((id) => {
    clearTimer(id);
    timers.current.delete(`leave-${id}`);
    commit(live.current.filter((x) => x.id !== id));
  }, []);

  /** Plays the leave animation, then removes the toast. */
  const dismiss = useCallback(
    (id) => {
      const item = live.current.find((x) => x.id === id);
      if (!item || item.leaving) return;
      clearTimer(id);
      commit(live.current.map((x) => (x.id === id ? { ...x, leaving: true } : x)));
      timers.current.set(`leave-${id}`, setTimeout(() => remove(id), LEAVE_MS));
    },
    [remove],
  );

  const schedule = useCallback(
    (id, duration) => {
      clearTimer(id);
      if (duration) timers.current.set(id, setTimeout(() => dismiss(id), duration));
    },
    [dismiss],
  );

  const show = useCallback(
    (input, type = 'info', options) => {
      const { title, description, duration = TOAST_DURATION[type] ?? TOAST_DURATION.info } = normalise(input, options);
      if (!title) return null;
      const same = live.current.find((x) => x.type === type && x.title === title && x.description === description && !x.leaving);
      if (same) {
        schedule(same.id, duration);
        return same.id;
      }
      idRef.current += 1;
      const id = idRef.current;
      const next = [...live.current, { id, type, title, description }];
      for (const old of next.slice(0, Math.max(0, next.length - MAX_TOASTS))) clearTimer(old.id);
      commit(next.slice(-MAX_TOASTS));
      schedule(id, duration);
      return id;
    },
    [schedule],
  );

  // No timer outlives the provider.
  useEffect(() => {
    const all = timers.current;
    return () => {
      for (const timer of all.values()) clearTimeout(timer);
      all.clear();
    };
  }, []);

  const api = useMemo(
    () => ({
      show,
      success: (m, o) => show(m, 'success', o),
      error: (m, o) => show(m, 'error', o),
      warning: (m, o) => show(m, 'warning', o),
      info: (m, o) => show(m, 'info', o),
      dismiss,
    }),
    [show, dismiss],
  );

  const render = (toast) => {
    const look = LOOK[toast.type] ?? LOOK.info;
    const Icon = look.icon;
    return (
      <div
        key={toast.id}
        data-toast-type={toast.type}
        className={cn(
          'pointer-events-auto flex w-full max-w-[22rem] items-start gap-3 rounded-2xl py-3 pl-3 pr-1.5 shadow-[0_8px_24px_rgba(40,35,50,0.10)] ring-1',
          look.card,
          toast.leaving ? 'toast-out' : 'toast-in',
        )}
      >
        <span aria-hidden="true" className={cn('mt-px flex h-6 w-6 shrink-0 items-center justify-center rounded-full', look.badge)}>
          <Icon className="h-4 w-4" strokeWidth={2.25} />
        </span>
        <div className="min-w-0 flex-1 pt-0.5">
          <p className="text-[14px] font-semibold leading-snug text-heading">{toast.title}</p>
          {toast.description && <p className="mt-0.5 text-[13px] leading-snug text-meta">{toast.description}</p>}
        </div>
        <button
          type="button"
          onClick={() => dismiss(toast.id)}
          className="-my-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-meta transition-colors hover:bg-black/5 hover:text-heading focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          aria-label={t('common.dismiss')}
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    );
  };

  return (
    <ToastContext.Provider value={api}>
      {children}
      {/* Phones: just above the bottom navigation (and the safe area). Wide screens: top right. */}
      <div className="pointer-events-none fixed inset-x-0 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-[60] flex flex-col items-center gap-2 px-3 lg:bottom-auto lg:left-auto lg:right-4 lg:top-4 lg:items-end lg:px-0">
        <div aria-live="assertive" className="flex w-full flex-col items-center gap-2 lg:items-end">
          {toasts.filter((x) => URGENT.has(x.type)).map(render)}
        </div>
        <div role="status" aria-live="polite" className="flex w-full flex-col items-center gap-2 lg:items-end">
          {toasts.filter((x) => !URGENT.has(x.type)).map(render)}
        </div>
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside ToastProvider');
  return ctx;
}
