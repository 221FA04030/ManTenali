import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CircleAlert, CircleCheck, Info, TriangleAlert, X } from 'lucide-react';
import { cn } from '../../lib/cn.js';

const ToastContext = createContext(null);

/** How long each kind stays (ms). Errors and warnings stay longer so they can be read. */
export const TOAST_DURATION = Object.freeze({ success: 3000, info: 3000, warning: 5000, error: 5000 });
/** At most this many toasts at once; the oldest goes first. */
const MAX_TOASTS = 3;

const ICONS = { success: CircleCheck, error: CircleAlert, warning: TriangleAlert, info: Info };
const ICON_TONE = { success: 'text-primary', error: 'text-red-600', warning: 'text-amber-600', info: 'text-meta' };
const ACCENT = { success: 'border-l-primary', error: 'border-l-red-600', warning: 'border-l-amber-500', info: 'border-l-gray-300' };
// Errors and warnings are announced straight away; the rest politely.
const URGENT = new Set(['error', 'warning']);

/**
 * App-wide toasts: `const toast = useToast(); toast.success('Saved')`.
 * Types: success, error, warning, info. Shown at the top, below the status bar,
 * without blocking taps around them. Success and info go after 3 s, errors and
 * warnings after 5 s; every toast can be dismissed. The same message shown again
 * while it is still on screen restarts its timer instead of stacking a copy.
 * Callers show a success toast only after the request has succeeded.
 */
export function ToastProvider({ children }) {
  const { t } = useTranslation();
  const [toasts, setToasts] = useState([]);
  const idRef = useRef(0);
  const timers = useRef(new Map());
  const live = useRef([]); // mirror of `toasts` for de-duplication inside callbacks

  const clearTimer = (id) => {
    clearTimeout(timers.current.get(id));
    timers.current.delete(id);
  };

  const dismiss = useCallback((id) => {
    clearTimer(id);
    live.current = live.current.filter((x) => x.id !== id);
    setToasts(live.current);
  }, []);

  const schedule = useCallback(
    (id, duration) => {
      clearTimer(id);
      if (duration) timers.current.set(id, setTimeout(() => dismiss(id), duration));
    },
    [dismiss],
  );

  const show = useCallback(
    (message, type = 'info', { duration = TOAST_DURATION[type] ?? TOAST_DURATION.info } = {}) => {
      if (!message) return null;
      const same = live.current.find((x) => x.type === type && x.message === message);
      if (same) {
        schedule(same.id, duration);
        return same.id;
      }
      idRef.current += 1;
      const id = idRef.current;
      const next = [...live.current, { id, message, type }];
      for (const old of next.slice(0, Math.max(0, next.length - MAX_TOASTS))) clearTimer(old.id);
      live.current = next.slice(-MAX_TOASTS);
      setToasts(live.current);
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
    const Icon = ICONS[toast.type] ?? Info;
    return (
      <div
        key={toast.id}
        data-toast-type={toast.type}
        className={cn(
          'toast-in pointer-events-auto flex w-full max-w-sm items-center gap-2.5 rounded-xl border-l-4 bg-white py-2.5 pl-3 pr-1.5 text-heading shadow-lift ring-1 ring-black/5',
          ACCENT[toast.type],
        )}
      >
        <Icon className={cn('h-5 w-5 shrink-0', ICON_TONE[toast.type])} aria-hidden="true" />
        <p className="min-w-0 flex-1 text-[14px] font-medium leading-snug">{toast.message}</p>
        <button
          type="button"
          onClick={() => dismiss(toast.id)}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-meta hover:bg-surface-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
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
      {/* Top of the screen, below the status bar; only the toasts themselves take taps. */}
      <div className="pointer-events-none fixed inset-x-0 top-[calc(max(env(safe-area-inset-top),8px)+8px)] z-[60] flex flex-col items-center gap-2 px-3">
        <div aria-live="assertive" className="flex w-full flex-col items-center gap-2">
          {toasts.filter((x) => URGENT.has(x.type)).map(render)}
        </div>
        <div role="status" aria-live="polite" className="flex w-full flex-col items-center gap-2">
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
