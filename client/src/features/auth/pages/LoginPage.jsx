import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from '../../../lib/zod.js';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import { Trans, useTranslation } from 'react-i18next';
import { CircleAlert, Globe, ShieldCheck } from 'lucide-react';
import { Photo } from '../../../components/ui/Photo.jsx';
import { FullScreenLoader } from '../../../components/ui/GreenAppleLoader.jsx';
import { Input } from '../../../components/ui/Input.jsx';
import { PasswordInput } from '../../../components/ui/PasswordInput.jsx';
import { Button } from '../../../components/ui/Button.jsx';
import { Checkbox } from '../../../components/ui/Checkbox.jsx';
import { Modal } from '../../../components/ui/Modal.jsx';
import { LegalDocument } from '../../static/components/LegalDocument.jsx';
import { useToast } from '../../../components/ui/Toast.jsx';
import { errorMessageKey, sendOnceAwake } from '../../../lib/apiClient.js';
import { cn } from '../../../lib/cn.js';
import { authApi } from '../api.js';
import { useAuth } from '../AuthContext.jsx';
import { GoogleSignInButton } from '../components/GoogleSignInButton.jsx';
import { BrandMark } from '../../../components/ui/BrandMark.jsx';
import { AuthNote } from '../components/AuthShell.jsx';
import { PasswordRules, newPasswordField } from '../components/PasswordRules.jsx';

/** Only allow same-app relative redirects (prevents open redirects via ?next=). */
export function safeNext(value) {
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.includes('\\') || value.startsWith('/login')) return '/';
  return value;
}

/** /signup and /register: the login screen on its "Sign up" tab, keeping any ?next=. */
export function SignupRedirect() {
  const [params] = useSearchParams();
  params.set('mode', 'register');
  return <Navigate to={`/login?${params}`} replace />;
}

const loginSchema = z.object({
  email: z.string().trim().email('auth.v.email'),
  password: z.string().min(1, 'auth.v.passwordRequired'),
});
const registerSchema = z
  .object({
    name: z.string().trim().min(2, 'auth.v.name').max(80, 'auth.v.name'),
    email: z.string().trim().email('auth.v.email'),
    password: newPasswordField,
    confirmPassword: z.string(),
    acceptTerms: z.boolean().refine((v) => v === true, 'auth.v.terms'),
  })
  .refine((v) => v.password === v.confirmPassword, { path: ['confirmPassword'], message: 'auth.v.passwordMatch' });

/**
 * "Terms of Use" and "Privacy Policy" links inside a sentence. They open the text over the form
 * (so nothing typed is lost, and it works inside the Android app too); /terms and /privacy are
 * the same text as pages.
 */
function TermsSentence({ i18nKey, onOpen }) {
  const link = (doc) => (
    <a
      href={`/${doc}`}
      onClick={(e) => {
        e.preventDefault();
        onOpen(doc);
      }}
      className="font-semibold text-primary underline underline-offset-2 hover:text-primary-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
    />
  );
  return <Trans i18nKey={i18nKey} components={{ terms: link('terms'), privacy: link('privacy') }} />;
}

function AuthForm({ mode, onSuccess, defaultEmail, remember, onRememberChange, onOpenLegal }) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const isRegister = mode === 'register';
  const {
    register,
    handleSubmit,
    setError,
    watch,
    getValues,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(isRegister ? registerSchema : loginSchema),
    mode: 'onTouched',
    defaultValues: { email: defaultEmail ?? '', ...(isRegister ? { acceptTerms: false } : {}) },
  });

  // True while sign-in waits for a sleeping server to wake (the button says so).
  const [waiting, setWaiting] = useState(false);
  const mutation = useMutation({
    mutationFn: ({ confirmPassword: _confirm, ...values }) =>
      // The verification email goes out in the language the person is using. Sign-up is sent
      // once only: a first attempt that timed out may already have created the account.
      isRegister
        ? authApi.register({ ...values, language: i18n.resolvedLanguage === 'te' ? 'te' : 'en' })
        // Sign-in: if the server is asleep, wait until it answers /health (up to 3 minutes), then
        // send it once more. Never more than two sign-in requests; a wrong password, a blocked
        // account or a rate limit is answered at once and never sent again.
        : sendOnceAwake(() => authApi.login({ ...values, remember }), { onWaiting: () => setWaiting(true) }),
    onSettled: () => setWaiting(false),
    onSuccess,
    onError: (err) => {
      const fields = err.fieldErrors ?? {};
      Object.entries(fields).forEach(([field, message]) => setError(field, { message }));
      // Sign-in answers 403 only for a blocked account: say so, not the generic "no permission".
      setError('root', { message: t(err.status === 401 ? 'auth.badCredentials' : err.status === 403 ? 'auth.accountBlocked' : errorMessageKey(err)) });
    },
  });

  const fieldError = (name) => {
    const msg = errors[name]?.message;
    return msg ? (msg.startsWith('auth.') ? t(msg) : msg) : undefined;
  };

  return (
    <form onSubmit={handleSubmit((v) => mutation.mutate(v))} noValidate className="flex flex-col gap-4">
      {isRegister && (
        <Input label={t('auth.name')} autoComplete="name" error={fieldError('name')} {...register('name')} />
      )}
      <Input
        label={t('auth.email')}
        type="email"
        inputMode="email"
        autoComplete="email"
        error={fieldError('email')}
        {...register('email')}
      />
      <PasswordInput
        label={t('auth.password')}
        autoComplete={isRegister ? 'new-password' : 'current-password'}
        hint={isRegister ? t('auth.passwordHint') : undefined}
        error={fieldError('password')}
        {...register('password')}
      />
      {isRegister ? (
        <>
          <PasswordRules value={watch('password')} />
          <PasswordInput label={t('auth.confirmPassword')} autoComplete="new-password" error={fieldError('confirmPassword')} {...register('confirmPassword')} />
          <Checkbox label={<TermsSentence i18nKey="auth.acceptTerms" onOpen={onOpenLegal} />} error={fieldError('acceptTerms')} {...register('acceptTerms')} />
        </>
      ) : (
        <div className="-mt-1 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <Checkbox label={t('auth.rememberMe')} checked={remember} onChange={(e) => onRememberChange(e.target.checked)} />
          <Link
            to="/forgot-password"
            // Read the field when tapped (it is uncontrolled), so the typed email comes along.
            onClick={(e) => {
              e.preventDefault();
              navigate('/forgot-password', { state: { email: getValues('email')?.trim() } });
            }}
            className="text-[14px] font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            {t('auth.forgotLink')}
          </Link>
        </div>
      )}
      {errors.root?.message && (
        <p role="alert" className="flex items-start gap-2 rounded-input bg-red-50 px-3 py-2.5 text-[14px] leading-snug text-red-800 ring-1 ring-inset ring-red-100">
          <CircleAlert className="mt-px h-4 w-4 shrink-0" aria-hidden="true" />
          {errors.root.message}
        </p>
      )}
      <Button type="submit" size="lg" fullWidth className="mt-1" loading={mutation.isPending} loadingText={t(isRegister ? 'loading.creatingAccount' : waiting ? 'loading.waking' : 'loading.signingIn')}>
        {isRegister ? t('auth.createAccount') : t('auth.login')}
      </Button>
    </form>
  );
}

export default function LoginPage() {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [params] = useSearchParams();
  const { user, status, waking, setSessionUser } = useAuth();
  const [mode, setMode] = useState(params.get('mode') === 'register' ? 'register' : 'login');
  // "Remember me": on by default (a phone app people stay signed in to); untick on shared devices.
  const [remember, setRemember] = useState(true);
  const [legal, setLegal] = useState(null); // 'terms' | 'privacy' while one is open
  const next = safeNext(params.get('next'));
  const isRegister = mode === 'register';

  const [googleWaiting, setGoogleWaiting] = useState(false);
  const googleMutation = useMutation({
    // Like password sign-in: at most two sends, the second only once the server answers /health.
    mutationFn: (idToken) => sendOnceAwake(() => authApi.google(idToken, { remember }), { onWaiting: () => setGoogleWaiting(true) }),
    onSettled: () => setGoogleWaiting(false),
    onSuccess: (u) => done(u),
    onError: (err) => toast.error(t('auth.googleFailed'), { description: t(err.status === 403 ? 'auth.accountBlocked' : errorMessageKey(err)) }),
  });

  function done(u, how = 'login') {
    setSessionUser(u);
    // Not confirmed yet: straight to "check your inbox" (the app itself stays closed until then).
    if (u.emailVerified === false) {
      navigate('/verify-email', { replace: true });
      return;
    }
    if (how === 'register') toast.success(t('toasts.accountCreated.title'), { description: t('toasts.accountCreated.desc', { name: u.name }) });
    else toast.success(t('auth.welcome', { name: u.name }));
    navigate(next, { replace: true });
  }

  // A saved session is being checked: show the same loader as the app, not a form that may vanish.
  if (status === 'loading') return <FullScreenLoader message={t(waking ? 'loading.waking' : 'loading.session')} />;
  if (user) return <Navigate to={user.emailVerified === false ? '/verify-email' : next} replace />;

  const otherLang = i18n.resolvedLanguage === 'te' ? 'en' : 'te';

  return (
    <div className="auth-screen min-h-dvh bg-surface-soft lg:grid lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
      {/* The campus banner first, the name, one line on what this is. */}
      <header className="relative isolate flex h-[clamp(15rem,42vh,20rem)] flex-col overflow-hidden bg-primary-dark text-white lg:sticky lg:top-0 lg:h-dvh">
        <Photo name="campus-main" eager sizes="(min-width: 1024px) 50vw, 100vw" className="absolute inset-0 -z-10 h-full w-full" />
        <div aria-hidden="true" className="absolute inset-0 -z-10 bg-gradient-to-b from-[rgb(var(--mt-green-dark)/0.55)] via-[rgb(var(--mt-green-dark)/0.35)] to-[rgb(var(--mt-green-dark)/0.9)]" />
        <div className="flex items-center justify-between px-5 pt-[max(env(safe-area-inset-top),16px)] lg:px-10 lg:pt-10">
          <div className="flex items-center gap-2.5">
            <span aria-hidden="true" className="flex h-10 w-10 items-center justify-center rounded-xl bg-white text-primary shadow-card">
              <BrandMark className="h-5 w-5" />
            </span>
            <span className="font-display text-[20px] font-bold tracking-[-0.02em]">{t('app.name')}</span>
          </div>
          <button
            type="button"
            lang={otherLang}
            onClick={() => i18n.changeLanguage(otherLang)}
            className="inline-flex h-10 items-center gap-1.5 rounded-full bg-white/15 px-3.5 text-[14px] font-semibold text-white ring-1 ring-inset ring-white/30 backdrop-blur-sm transition-colors hover:bg-white/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <Globe className="h-4 w-4" aria-hidden="true" />
            {otherLang === 'te' ? t('common.telugu') : t('common.english')}
          </button>
        </div>
        <div className="mt-auto px-5 pb-12 lg:px-10 lg:pb-14">
          <p className="max-w-[22rem] font-display text-[26px] font-bold leading-[1.15] [text-shadow:0_1px_12px_rgba(0,0,0,0.3)] lg:max-w-md lg:text-[38px]">
            {t('auth.heroTitle')}
          </p>
          <p className="mt-2 max-w-[24rem] text-[15px] leading-snug text-white/85 lg:text-[17px]">{t('auth.welcomeLine')}</p>
        </div>
      </header>

      {/* The form: a sheet that rises over the photo on phones, its own column on wide screens. */}
      <main className="relative -mt-6 rounded-t-[24px] bg-surface-soft px-5 pb-10 pt-7 lg:mt-0 lg:flex lg:items-center lg:justify-center lg:rounded-none lg:px-10 lg:py-12">
        {/* A section, not a div: app pages' "main > div" column rule (styles/index.css) would widen it. */}
        <section className="mx-auto w-full max-w-[26rem]">
          <h1 className="font-display text-[26px] font-bold leading-tight text-heading">
            {isRegister ? t('auth.registerTitle') : t('auth.loginTitle')}
          </h1>
          <p className="mt-1 text-[15px] leading-snug text-meta">{isRegister ? t('auth.registerSub') : t('auth.loginSub')}</p>

          <div role="tablist" aria-label={t('auth.chooseMode')} className="mt-5 grid grid-cols-2 gap-1 rounded-input bg-white p-1 ring-1 ring-inset ring-line">
            {['login', 'register'].map((m) => (
              <button
                key={m}
                role="tab"
                type="button"
                aria-selected={mode === m}
                onClick={() => setMode(m)}
                className={cn(
                  'min-h-tap rounded-control text-[15px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
                  mode === m ? 'bg-primary text-white shadow-sm' : 'text-meta hover:text-heading',
                )}
              >
                {m === 'login' ? t('auth.login') : t('auth.register')}
              </button>
            ))}
          </div>

          <div className="mt-5 rounded-card bg-white p-5 shadow-card ring-1 ring-line">
            {location.state?.notice === 'passwordReset' && (
              <div className="mb-4">
                <AuthNote tone="success">{t('auth.passwordResetDone')}</AuthNote>
              </div>
            )}
            <AuthForm
              key={mode}
              mode={mode}
              onSuccess={(u) => done(u, mode)}
              defaultEmail={location.state?.email}
              remember={remember}
              onRememberChange={setRemember}
              onOpenLegal={setLegal}
            />
            {import.meta.env.VITE_GOOGLE_CLIENT_ID && (
              <>
                <div className="my-5 flex items-center gap-3 text-[13px] text-meta">
                  <span className="h-px flex-1 bg-line" />
                  {t('auth.or')}
                  <span className="h-px flex-1 bg-line" />
                </div>
                <GoogleSignInButton onCredential={(token) => googleMutation.mutate(token)} disabled={googleMutation.isPending} />
                {googleMutation.isPending && (
                  <p role="status" className="mt-2 text-center text-[13px] text-meta">
                    {t(googleWaiting ? 'loading.waking' : 'loading.signingIn')}
                  </p>
                )}
                <p className="mt-3 text-center text-[12.5px] leading-snug text-meta">
                  <TermsSentence i18nKey="auth.googleTerms" onOpen={setLegal} />
                </p>
              </>
            )}
          </div>

          <p className="mt-5 text-center text-[15px] text-meta">
            {isRegister ? t('auth.haveAccount') : t('auth.newHere')}{' '}
            <button
              type="button"
              onClick={() => setMode(isRegister ? 'login' : 'register')}
              className="font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              {isRegister ? t('auth.login') : t('auth.createAccount')}
            </button>
          </p>

          <p className="mt-6 flex items-start justify-center gap-2 px-2 text-center text-[13px] leading-relaxed text-meta">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-secondary-text" aria-hidden="true" />
            <span>{t('auth.privacyNote')}</span>
          </p>
        </section>
        <Modal open={Boolean(legal)} onClose={() => setLegal(null)} title={legal ? t(`legal.${legal}.title`) : ''}>
          {legal && <LegalDocument doc={legal} headingLevel={3} />}
        </Modal>
      </main>
    </div>
  );
}
