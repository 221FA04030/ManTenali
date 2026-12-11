import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { PhotoBand } from '../../../components/ui/Header.jsx';
import { PHOTO_CREDITS } from '../../../lib/photos.js';
import { usePageTitle } from '../../../lib/usePageTitle.js';
import { canGoBackInApp } from '../../../lib/useGoBack.js';

/**
 * About ManaVignan, and the credits for every photograph the app uses
 * (title, author, licence and a link to the source, as CC BY / CC BY-SA ask).
 */
export default function AboutPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  usePageTitle(t('pages.about'));
  return (
    <>
      <PhotoBand
        photo="campus-main"
        title={t('pages.about')}
        subtitle={t('app.name')}
        onBack={() => (canGoBackInApp() ? navigate(-1) : navigate('/'))}
      />
      <div className="page-wide flex flex-col gap-8 px-4 pb-10 pt-5">
        <section>
          <h2 className="font-display text-[20px] font-bold tracking-[-0.02em] text-heading">{t('app.name')}</h2>
          <p className="mt-2 max-w-prose text-[15px] leading-relaxed text-ink-muted">{t('about.body')}</p>
        </section>
        <section aria-labelledby="photo-credits">
          <h2 id="photo-credits" className="font-display text-[20px] font-bold tracking-[-0.02em] text-heading">
            {t('photoCredits.title')}
          </h2>
          <p className="mt-1 text-[13px] text-meta">{t('photoCredits.intro')}</p>
          <ul className="mt-3 divide-y divide-line border-y border-line">
            {PHOTO_CREDITS.filter((c) => c.author && c.source).map((c) => (
              <li key={c.key} className="py-2.5 text-[13px] leading-snug">
                <a href={c.source} target="_blank" rel="noopener noreferrer" className="font-semibold text-heading hover:text-primary hover:underline">
                  {t('photoCredits.line', { title: c.title.replace(/\.(jpe?g|png|webp)$/i, ''), author: c.author })}
                </a>
                <span className="text-meta">
                  {' · '}
                  {c.licenceUrl ? (
                    <a href={c.licenceUrl} target="_blank" rel="noopener noreferrer" className="hover:underline">
                      {c.licence}
                    </a>
                  ) : (
                    c.licence
                  )}
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </>
  );
}
