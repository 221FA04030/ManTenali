import { useTranslation } from 'react-i18next';
import { BrandMark } from '../../../components/ui/BrandMark.jsx';

/**
 * Frame for the account screens outside the app (forgot / reset password, confirm email):
 * the brand on top and one white card, centred, the same look as the login form.
 */
export function AuthShell({ icon: Icon, title, sub, children }) {
  const { t } = useTranslation();
  return (
    <div className="auth-screen flex min-h-dvh flex-col bg-surface-soft px-5 pb-10 pt-[max(env(safe-area-inset-top),20px)]">
      <div className="mx-auto flex w-full max-w-[26rem] items-center gap-2.5">
        <span aria-hidden="true" className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary-dark text-white shadow-card">
          <BrandMark className="h-5 w-5" />
        </span>
        <span className="font-display text-[20px] font-bold tracking-[-0.02em] text-heading">{t('app.name')}</span>
      </div>
      <main className="mx-auto mt-8 w-full max-w-[26rem] flex-1">
        {/* A section, not a div: app pages' "main > div" column rule (styles/index.css) would widen it. */}
        <section className="rounded-card bg-white p-6 shadow-card ring-1 ring-line">
          {Icon && (
            <span aria-hidden="true" className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-primary-light text-primary">
              <Icon className="h-6 w-6" />
            </span>
          )}
          <h1 className="font-display text-[24px] font-bold leading-tight text-heading">{title}</h1>
          {sub && <p className="mt-2 text-[15px] leading-snug text-meta">{sub}</p>}
          <div className="mt-5">{children}</div>
        </section>
      </main>
    </div>
  );
}

/** A coloured note inside the card: success (green), error (red) or plain info. */
export function AuthNote({ tone = 'info', children }) {
  const tones = {
    success: 'bg-green-50 text-green-900 ring-green-100',
    error: 'bg-red-50 text-red-800 ring-red-100',
    info: 'bg-primary-light text-heading ring-line',
  };
  return (
    <p role={tone === 'error' ? 'alert' : 'status'} className={`rounded-input px-3 py-2.5 text-[14px] leading-snug ring-1 ring-inset ${tones[tone]}`}>
      {children}
    </p>
  );
}
