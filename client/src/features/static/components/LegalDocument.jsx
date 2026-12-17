import { useTranslation } from 'react-i18next';

/** The Terms of Use or Privacy Policy text (locales: legal.terms / legal.privacy). */
export function LegalDocument({ doc, headingLevel = 2 }) {
  const { t } = useTranslation();
  const sections = t(`legal.${doc}.sections`, { returnObjects: true });
  const H = `h${headingLevel}`;
  return (
    <div className="flex flex-col gap-5 text-[15px] leading-relaxed text-ink">
      <p className="text-meta">{t(`legal.${doc}.intro`)}</p>
      {Array.isArray(sections) &&
        sections.map((s) => (
          <section key={s.h}>
            <H className="mb-1 text-[16px] font-semibold text-heading">{s.h}</H>
            <p>{s.p}</p>
          </section>
        ))}
      <p className="border-t border-line pt-4 text-[13px] text-meta">
        {t('legal.updated')} · {t('legal.contact')}
      </p>
    </div>
  );
}
