import { useEffect, useRef, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { CircleCheck, Link2Off, MailCheck } from 'lucide-react';
import { Button } from '../../../components/ui/Button.jsx';
import { FullScreenLoader } from '../../../components/ui/GreenAppleLoader.jsx';
import { errorMessageKey } from '../../../lib/apiClient.js';
import { authApi } from '../api.js';
import { useAuth } from '../AuthContext.jsx';
import { useLinkToken } from '../linkToken.js';
import { AuthNote, AuthShell } from '../components/AuthShell.jsx';

const COOLDOWN_SECONDS = 60;

/** Counts down once a second to zero. */
function useCountdown(initial) {
  const [left, setLeft] = useState(initial);
  useEffect(() => {
    if (left <= 0) return undefined;
    const id = setTimeout(() => setLeft((s) => Math.max(0, s - 1)), 1000);
    return () => clearTimeout(id);
  }, [left]);
  return [left, setLeft];
}

/**
 * "Please verify your email address": shown after sign-up and whenever an unconfirmed account
 * signs in (the app sends it here; the server refuses everything else). Resend has a 60 s
 * countdown, matching the server's cooldown.
 */
function Pending({ user }) {
  const { t } = useTranslation();
  const { refresh, logout } = useAuth();
  // The server says when the last email went out, so the countdown matches its cooldown.
  const sinceSent = user.verificationSentAt ? (Date.now() - new Date(user.verificationSentAt).getTime()) / 1000 : Infinity;
  const [left, setLeft] = useCountdown(Math.max(0, Math.ceil(COOLDOWN_SECONDS - sinceSent)));
  const [note, setNote] = useState(user.verificationEmailSent === false ? { tone: 'error', key: 'auth.verify.notSent' } : null);

  const resend = useMutation({
    mutationFn: authApi.resendVerification,
    onSuccess: (r) => {
      if (r.alreadyVerified) return refresh();
      setLeft(r.retryAfter || COOLDOWN_SECONDS);
      setNote(r.emailSent ? { tone: 'success', key: 'auth.verify.resent' } : { tone: 'error', key: 'auth.verify.notSent' });
      return undefined;
    },
    onError: (err) => {
      if (err.status === 429) setLeft(Number(err.fieldErrors?.retryAfter) || COOLDOWN_SECONDS);
      setNote({ tone: 'error', key: errorMessageKey(err) });
    },
  });
  const check = useMutation({
    mutationFn: () => refresh(),
    onSuccess: (r) => {
      if (r?.data?.emailVerified === false) setNote({ tone: 'info', key: 'auth.verify.stillPending' });
    },
  });

  // Confirmed in another tab or on another device: notice when the person comes back here.
  useEffect(() => {
    const onVisible = () => document.visibilityState === 'visible' && refresh();
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [refresh]);

  return (
    <AuthShell icon={MailCheck} title={t('auth.verify.title')}>
      <div className="flex flex-col gap-4">
        <p className="text-[15px] leading-snug text-meta">
          {t('auth.verify.sentTo')}
          <br />
          <strong className="break-all text-heading" data-testid="verify-email-address">
            {user.email}
          </strong>
        </p>
        <p className="text-[15px] leading-snug text-body">{t('auth.verify.steps')}</p>
        {note && <AuthNote tone={note.tone}>{t(note.key)}</AuthNote>}
        <Button size="lg" fullWidth onClick={() => check.mutate()} loading={check.isPending}>
          {t('auth.verify.done')}
        </Button>
        <Button variant="secondary" fullWidth disabled={left > 0} loading={resend.isPending} onClick={() => resend.mutate()}>
          {left > 0 ? t('auth.verify.resendIn', { seconds: left }) : t('auth.verify.resend')}
        </Button>
        <button
          type="button"
          onClick={() => logout()}
          className="min-h-tap text-center text-[15px] font-semibold text-primary underline-offset-4 hover:underline"
        >
          {t('auth.verify.otherAccount')}
        </button>
      </div>
    </AuthShell>
  );
}

/** Opened from the email's link: confirms once, then says so. */
function ConfirmLink({ token, onDone }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { user, refresh } = useAuth();
  const verify = useMutation({
    mutationFn: () => authApi.verifyEmail(token),
    onSuccess: () => refresh(),
  });
  // Exactly one request, even when React runs effects twice in development.
  const sent = useRef(false);
  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    verify.mutate();
  }, [verify]);

  if (verify.isIdle || verify.isPending) return <FullScreenLoader message={t('auth.verify.checking')} />;
  if (verify.isSuccess) {
    return (
      <AuthShell icon={CircleCheck} title={t('auth.verify.successTitle')} sub={t('auth.verify.success')}>
        <Button size="lg" fullWidth onClick={() => navigate(user ? '/' : '/login', { replace: true })}>
          {user ? t('auth.verify.continue') : t('auth.verify.signIn')}
        </Button>
      </AuthShell>
    );
  }
  const expired = verify.error?.fieldErrors?.token === 'invalid_or_expired' || verify.error?.status === 400;
  if (!expired) {
    return (
      <AuthShell icon={Link2Off} title={t('auth.verify.failTitle')}>
        <AuthNote tone="error">{t(errorMessageKey(verify.error))}</AuthNote>
        <Button className="mt-4" fullWidth variant="secondary" onClick={() => verify.mutate()}>
          {t('common.retry')}
        </Button>
      </AuthShell>
    );
  }
  // Already confirmed (e.g. the link opened twice): nothing to fix.
  if (user?.emailVerified) return <Navigate to="/" replace />;
  return (
    <AuthShell icon={Link2Off} title={t('auth.verify.failTitle')} sub={user ? t('auth.verify.failSignedIn') : t('auth.verify.fail')}>
      {user ? (
        <Button size="lg" fullWidth onClick={onDone}>
          {t('auth.verify.resend')}
        </Button>
      ) : (
        <Button size="lg" fullWidth onClick={() => navigate('/login', { replace: true })}>
          {t('auth.verify.signIn')}
        </Button>
      )}
    </AuthShell>
  );
}

export default function VerifyEmailPage() {
  const { t } = useTranslation();
  const token = useLinkToken();
  const { user, status, waking } = useAuth();
  // Once a link has been tried, "send a new one" switches this page to the inbox state.
  const [dismissed, setDismissed] = useState(null);
  const linkToken = token && token !== dismissed ? token : null;

  // key: a newer link opened on this same page starts a fresh confirmation.
  if (linkToken) return <ConfirmLink key={linkToken} token={linkToken} onDone={() => setDismissed(linkToken)} />;
  if (status === 'loading') return <FullScreenLoader message={t(waking ? 'loading.waking' : 'loading.session')} />;
  if (!user) return <Navigate to="/login" replace />;
  if (user.emailVerified !== false) return <Navigate to="/" replace />;
  return <Pending user={user} />;
}
