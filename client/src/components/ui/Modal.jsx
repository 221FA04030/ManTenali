import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useCloseOnSystemBack } from '../../lib/systemBack.js';

/** Accessible modal dialog: Escape and backdrop close, focus moves inside. */
export function Modal({ open, onClose, title, children, footer }) {
  const { t } = useTranslation();
  const titleId = useId();
  const panelRef = useRef(null);
  // Keep the latest onClose without re-running the open/close effect: re-running it
  // on every render would steal focus from inputs inside the dialog while typing.
  const onCloseRef = useRef(onClose);
  useCloseOnSystemBack(open, onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return undefined;
    const previous = document.activeElement;
    panelRef.current?.focus();
    const onKey = (e) => e.key === 'Escape' && onCloseRef.current?.();
    document.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
      previous?.focus?.();
    };
  }, [open]);

  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
      <button
        type="button"
        aria-label={t('common.close')}
        className="absolute inset-0 bg-ink/40"
        onClick={onClose}
        tabIndex={-1}
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="relative z-10 max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-t-[20px] bg-white p-5 pt-3 shadow-float sm:rounded-[20px] sm:pt-5"
      >
        {/* The sheet's grab handle (phones only), so it reads as a sheet from the bottom. */}
        <div aria-hidden="true" className="mx-auto mb-3 h-1 w-10 rounded-full bg-line sm:hidden" />
        <div className="mb-4 flex items-start justify-between gap-3">
          <h2 id={titleId} className="font-display text-[20px] font-bold tracking-[-0.02em] leading-tight text-ink">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('common.close')}
            className="flex min-h-tap min-w-tap items-center justify-center rounded-full text-ink-muted hover:bg-brand-50"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
        {children}
        {footer && <div className="mt-5 flex justify-end gap-2">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}
