import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CircleAlert, CircleCheck, Info, TriangleAlert, X } from 'lucide-react';
import { cn } from '../../lib/cn.js';

const ToastContext = createContext(null);

/** How long each kind stays (ms). Errors and warnings stay longer so they can be read. */
export const TOAST_DURATION = Object.freeze({ success: 3000, info: 3000, warning: 5000, error: 5000 });
/** At most this many toasts at once; the oldest goes first. */
const MAX_TOASTS = 3;
/** Length of the leave animation: fade, then the space closes (instant with reduced motion). */
export const LEAVE_MS = 220;
/** A sideways swipe this far (px) dismisses a toast on touch screens. */
const SWIPE_DISMISS = 72;

/**
 * One look for every type: a white card with a hairline edge and a soft
 * shadow. Only the small icon tile and the time line carry the type's colour.
 */
const TONE = {
  success: { icon: CircleCheck, tile: 'bg-secondary/10 text-secondary-text', bar: 'bg-secondary' },
  error: { icon: CircleAlert, tile: 'bg-[rgb(var(--mt-error)/0.1)] text-[rgb(var(--mt-error))]', bar: 'bg-[rgb(var(--mt-error))]' },
  warning: { icon: TriangleAlert, tile: 'bg-[rgb(var(--mt-copper)/0.18)] text-accent', bar: 'bg-[rgb(var(--mt-copper))]' },
  info: { icon: Info, tile: 'bg-primary-light text-primary', bar: 'bg-primary' },
};
// Errors and warnings are announced at once; the rest politely.
const URGENT = new Set(['error', 'warning']);

/** toast.success('Saved') or toast.success('Post published!', { description: '...' }) or toast.success({ title, description }). */
function normalise(input, options = {}) {
  if (input && typeof input === 'object') return { title: input.title, description: input.description, ...options };
  return { title: input, ...options };
}

/** One notification: hover or focus pauses its timer; on touch screens it can be swiped away. */
function ToastCard({ toast, onDismiss, onPause, onResume, dismissLabel }) {
  const tone = TONE[toast.type] ?? TONE.info;
  const Icon = tone.icon;
  const drag = useRef(null);
  const [dx, setDx] = useState(0);

  const onPointerDown = (e) => {
    if (e.pointerType === 'mouse' || e.target.closest('button')) return;
    drag.current = { x: e.clientX, id: e.pointerId };
    onPause(toast.id);
  };
  const onPointerMove = (e) => {
    if (drag.current?.id === e.pointerId) setDx(e.clientX - drag.current.x);
  };
  const onPointerEnd = (e) => {
    if (drag.current?.id !== e.pointerId) return;
    drag.current = null;
    if (Math.abs(dx) > SWIPE_DISMISS) onDismiss(toast.id);
    else onResume(toast.id);
    setDx(0);
  };

  return (
    // The outer grid lets a leaving toast close its space smoothly, so the others never jump.
    <div data-toast-type={toast.type} className={cn('toast-item grid w-full max-w-[24rem] pointer-events-auto', toast.leaving ? 'toast-out' : 'toast-in')}>
      <div className={cn('min-h-0', toast.leaving && 'overflow-hidden')}>
        <div className="py-1">
          <div
            onMouseEnter={() => onPause(toast.id)}
            onMouseLeave={() => onResume(toast.id)}
            onFocus={() => onPause(toast.id)}
            onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && onResume(toast.id)}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerEnd}
            onPointerCancel={onPointerEnd}
            style={dx ? { transform: `translateX(${dx}px)`, opacity: Math.max(0.2, 1 - Math.abs(dx) / 220) } : undefined}
            className={cn(
              'relative flex items-start gap-3 overflow-hidden rounded-[14px] bg-white py-3 pl-3 pr-2 ring-1 ring-[rgb(var(--mt-text)/0.08)]',
              'shadow-[0_10px_28px_-8px_rgb(var(--mt-text)/0.22),0_2px_6px_-1px_rgb(var(--mt-text)/0.08)]',
              'touch-pan-y select-none transition-transform duration-150',
              dx && 'transition-none',
            )}
          >
            <span aria-hidden="true" className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px]', tone.tile)}>
              <Icon className="h-[18px] w-[18px]" strokeWidth={2.1} />
            </span>
            <div className="min-w-0 flex-1 pt-[5px]">
              <p className="text-[14px] font-semibold leading-[1.3] text-heading">{toast.title}</p>
              {toast.description && <p className="mt-0.5 text-[13px] leading-[1.4] text-meta">{toast.description}</p>}
            </div>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-meta transition-colors hover:bg-gray-100 hover:text-heading focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              aria-label={dismissLabel}
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
            {/* How long until it goes: a hairline that runs down, and stops while paused. */}
            {toast.duration > 0 && (
              <span
                key={toast.round}
                aria-hidden="true"
                data-toast-timer=""
                style={{ animationDuration: `${toast.duration}ms`, animationPlayState: toast.paused ? 'paused' : 'running' }}
                className={cn('toast-timer absolute inset-x-0 bottom-0 h-[2px] origin-left opacity-50 motion-reduce:hidden', tone.bar)}
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * App-wide toasts: `const toast = useToast(); toast.success('Post published!', { description })`.
 * Types: success, error, warning, info; a short title and an optional one-line
 * description. Phones: just above the bottom navigation, rising in; wide
 * screens: top right, sliding in from the side. Only the cards take taps.
 * Success and info go after 3 s, errors and warnings after 5 s; pointing at a
 * toast (or focusing it) pauses its timer, and every toast can be dismissed by
 * its button or, on touch screens, by swiping it sideways. The same toast shown
 * again while on screen restarts its timer instead of stacking a copy.
 * Callers show a success toast only after the server confirmed the action.
 */
export function ToastProvider({ children }) {
  const { t } = useTranslation();
  const [toasts, setToasts] = useState([]);
  const idRef = useRef(0);
  const timers = useRef(new Map()); // id -> timeout; `leave-${id}` -> leave timeout
  const clock = useRef(new Map()); // id -> { endsAt, remaining } for pausing
  const live = useRef([]); // mirror of `toasts` for de-duplication inside callbacks

  // Plain helpers over refs and the state setter, so they never change between renders.
  const [{ commit, patch, clearTimer }] = useState(() => {
    const commitFn = (next) => {
      live.current = next;
      setToasts(next);
    };
    return {
      commit: commitFn,
      patch: (id, change) => commitFn(live.current.map((x) => (x.id === id ? { ...x, ...change } : x))),
      clearTimer: (id) => {
        clearTimeout(timers.current.get(id));
        timers.current.delete(id);
      },
    };
  });

  const remove = useCallback((id) => {
    clearTimer(id);
    timers.current.delete(`leave-${id}`);
    clock.current.delete(id);
    commit(live.current.filter((x) => x.id !== id));
  }, [commit, clearTimer]);

  /** Plays the leave animation, then removes the toast. */
  const dismiss = useCallback(
    (id) => {
      const item = live.current.find((x) => x.id === id);
      if (!item || item.leaving) return;
      clearTimer(id);
      patch(id, { leaving: true });
      timers.current.set(`leave-${id}`, setTimeout(() => remove(id), LEAVE_MS));
    },
    [remove, patch, clearTimer],
  );

  const schedule = useCallback(
    (id, duration) => {
      clearTimer(id);
      if (!duration) return;
      clock.current.set(id, { endsAt: Date.now() + duration, remaining: duration });
      timers.current.set(id, setTimeout(() => dismiss(id), duration));
    },
    [dismiss, clearTimer],
  );

  const pause = useCallback((id) => {
    const item = live.current.find((x) => x.id === id);
    const c = clock.current.get(id);
    if (!item || item.leaving || item.paused || !c) return;
    clearTimer(id);
    c.remaining = Math.max(0, c.endsAt - Date.now());
    patch(id, { paused: true });
  }, [patch, clearTimer]);

  const resume = useCallback(
    (id) => {
      const item = live.current.find((x) => x.id === id);
      const c = clock.current.get(id);
      if (!item || item.leaving || !item.paused || !c) return;
      patch(id, { paused: false });
      c.endsAt = Date.now() + c.remaining;
      timers.current.set(id, setTimeout(() => dismiss(id), c.remaining));
    },
    [dismiss, patch],
  );

  const show = useCallback(
    (input, type = 'info', options) => {
      const { title, description, duration = TOAST_DURATION[type] ?? TOAST_DURATION.info } = normalise(input, options);
      if (!title) return null;
      const same = live.current.find((x) => x.type === type && x.title === title && x.description === description && !x.leaving);
      if (same) {
        patch(same.id, { round: same.round + 1, paused: false }); // the time line starts over too
        schedule(same.id, duration);
        return same.id;
      }
      idRef.current += 1;
      const id = idRef.current;
      const next = [...live.current, { id, type, title, description, duration, round: 0, paused: false }];
      for (const old of next.slice(0, Math.max(0, next.length - MAX_TOASTS))) {
        clearTimer(old.id);
        clock.current.delete(old.id);
      }
      commit(next.slice(-MAX_TOASTS));
      schedule(id, duration);
      return id;
    },
    [schedule, commit, patch, clearTimer],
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

  // Development only: lets the browser checks show each type (`window.__mtToast.warning('...')`).
  useEffect(() => {
    if (!import.meta.env.DEV) return undefined;
    window.__mtToast = api;
    return () => delete window.__mtToast;
  }, [api]);

  const render = (toast) => (
    <ToastCard key={toast.id} toast={toast} onDismiss={dismiss} onPause={pause} onResume={resume} dismissLabel={t('common.dismiss')} />
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      {/* Phones: just above the bottom navigation (and the safe area). Wide screens: top right. */}
      <div className="toast-region pointer-events-none fixed inset-x-0 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-[60] flex flex-col items-center px-3 lg:bottom-auto lg:left-auto lg:right-4 lg:top-4 lg:w-[24rem] lg:items-end lg:px-0">
        <div aria-live="assertive" className="flex w-full flex-col items-center lg:items-end">
          {toasts.filter((x) => URGENT.has(x.type)).map(render)}
        </div>
        <div role="status" aria-live="polite" className="flex w-full flex-col items-center lg:items-end">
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
