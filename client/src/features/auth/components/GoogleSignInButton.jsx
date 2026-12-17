import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CircleAlert } from 'lucide-react';

const GIS_SRC = 'https://accounts.google.com/gsi/client';
let scriptPromise;

function loadGoogleScript() {
  scriptPromise ??= new Promise((resolve, reject) => {
    if (window.google?.accounts?.id) return resolve();
    const script = document.createElement('script');
    script.src = GIS_SRC;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      scriptPromise = undefined;
      reject(new Error('Google script failed to load'));
    };
    document.head.appendChild(script);
  });
  return scriptPromise;
}

/**
 * "Continue with Google" via Google Identity Services: Google's own button opens Google's
 * account chooser, and the signed ID token it returns is sent to POST /auth/google, where the
 * server verifies it with Google's keys (nothing the browser says about the person is trusted).
 * Hidden entirely when VITE_GOOGLE_CLIENT_ID is not configured; if Google's script cannot load
 * (offline, blocked) it says so and offers to try again. Closing Google's window is a plain
 * cancel: nothing happens and the person stays on the form.
 */
export function GoogleSignInButton({ onCredential, disabled }) {
  const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;
  const { t, i18n } = useTranslation();
  const ref = useRef(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const callbackRef = useRef(onCredential);
  callbackRef.current = onCredential;

  useEffect(() => {
    if (!clientId) return undefined;
    let cancelled = false;
    loadGoogleScript()
      .then(() => {
        if (cancelled || !ref.current) return;
        window.google.accounts.id.initialize({
          client_id: clientId,
          callback: (response) => response?.credential && callbackRef.current(response.credential),
          ux_mode: 'popup',
        });
        window.google.accounts.id.renderButton(ref.current, {
          theme: 'outline',
          size: 'large',
          shape: 'pill',
          text: 'continue_with',
          width: Math.min(ref.current.offsetWidth || 320, 400),
          locale: i18n.language,
        });
      })
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [clientId, i18n.language, attempt]);

  if (!clientId) return null;
  if (failed) {
    return (
      <div role="status" className="flex items-start gap-2 rounded-input bg-amber-50 px-3 py-2.5 text-[14px] leading-snug text-amber-900 ring-1 ring-inset ring-amber-100">
        <CircleAlert className="mt-px h-4 w-4 shrink-0" aria-hidden="true" />
        <span className="flex-1">
          {t('auth.googleUnavailable')}{' '}
          <button
            type="button"
            onClick={() => {
              setFailed(false);
              setAttempt((n) => n + 1);
            }}
            className="font-semibold underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            {t('auth.googleRetry')}
          </button>
        </span>
      </div>
    );
  }
  return (
    <div
      ref={ref}
      className={disabled ? 'pointer-events-none flex min-h-tap justify-center opacity-60' : 'flex min-h-tap justify-center'}
    />
  );
}
