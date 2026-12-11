import { useEffect, useRef } from 'react';

/**
 * Overlays (dialogs, the menu, the admin drawer) that are open now, newest last.
 *
 * Android's back button should close an open overlay before it leaves the screen. The
 * Android app asks `window.__mvBack()` first: it closes the newest overlay and returns true,
 * or returns false when none is open (then the app goes back a screen as usual). Browser
 * history is not touched, so navigation done while or right after an overlay closes is
 * never undone.
 */
const open = [];

export function closeTopOverlay() {
  const close = open[open.length - 1];
  if (!close) return false;
  close();
  return true;
}

if (typeof window !== 'undefined') window.__mvBack = closeTopOverlay;

/** Register an overlay while `isOpen`, so the system back button closes it (see above). */
export function useCloseOnSystemBack(isOpen, onClose) {
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);
  useEffect(() => {
    if (!isOpen) return undefined;
    const close = () => onCloseRef.current?.();
    open.push(close);
    return () => {
      const i = open.lastIndexOf(close);
      if (i >= 0) open.splice(i, 1);
    };
  }, [isOpen]);
}
