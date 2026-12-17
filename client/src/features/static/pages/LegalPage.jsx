import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft } from 'lucide-react';
import { BrandMark } from '../../../components/ui/BrandMark.jsx';
import { LegalDocument } from '../components/LegalDocument.jsx';

/**
 * /terms and /privacy: open without signing in (they are linked from sign-up), in the same
 * calm frame as the other account screens.
 */
export default function LegalPage({ doc }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const title = t(`legal.${doc}.title`);
  useEffect(() => {
    document.title = `${title} · ${t('app.name')}`;
  }, [title, t]);
  return (
    <div className="auth-screen min-h-dvh bg-surface-soft px-5 pb-12 pt-[max(env(safe-area-inset-top),20px)]">
      <div className="mx-auto flex w-full max-w-2xl items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span
            aria-hidden="true"
            className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary-dark text-white shadow-card"
          >
            <BrandMark className="h-5 w-5" />
          </span>
          <span className="font-display text-[20px] font-bold tracking-[-0.02em] text-heading">
            {t('app.name')}
          </span>
        </div>
        <button
          type="button"
          onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/login'))}
          className="inline-flex min-h-tap items-center gap-1.5 rounded-full px-3 text-[14px] font-semibold text-primary hover:bg-primary-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          {t('legal.back')}
        </button>
      </div>
      <main className="mx-auto mt-8 w-full max-w-2xl">
        <article className="rounded-card bg-white p-6 shadow-card ring-1 ring-line sm:p-8">
          <h1 className="mb-4 font-display text-[26px] font-bold leading-tight text-heading">
            {title}
          </h1>
          <LegalDocument doc={doc} />
        </article>
      </main>
    </div>
  );
}
