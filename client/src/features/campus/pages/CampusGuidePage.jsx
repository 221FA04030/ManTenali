import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  BedDouble,
  BookOpen,
  Bus,
  ExternalLink,
  GraduationCap,
  HeartPulse,
  LifeBuoy,
  Mail,
  Phone,
  PartyPopper,
  SearchCheck,
  Trophy,
  Users,
  Wifi,
} from 'lucide-react';
import { PhotoBand } from '../../../components/ui/Header.jsx';
import { usePageTitle } from '../../../lib/usePageTitle.js';
import { CAMPUS_SECTIONS, CAMPUS_CONTACTS, OFFICIAL_SITE } from '../campusGuide.js';

const ICONS = {
  hostels: BedDouble,
  transport: Bus,
  library: BookOpen,
  health: HeartPulse,
  sports: Trophy,
  studentLife: Users,
  fests: PartyPopper,
  facilities: Wifi,
  support: LifeBuoy,
  schools: GraduationCap,
};

const sourceLabel = (url) => url.replace(/^https?:\/\/(www\.)?/, '');

/**
 * /campus - the campus guide: what the official Vignan website says about hostels, buses,
 * the library, health care, sports, student life and support, each section linked to the
 * page it came from, plus published contacts. Facts only (campusGuide.js); ManaVignan is
 * independent, and the page says so before anything else.
 */
export default function CampusGuidePage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  usePageTitle(t('pages.campus'));

  return (
    <>
      <PhotoBand
        photo="campus-main"
        title={t('campus.title')}
        subtitle={t('campus.subtitle')}
        onBack={() => (window.history.length > 1 ? navigate(-1) : navigate('/'))}
      />
      <div className="page-wide flex flex-col gap-5 px-4 pb-10 pt-4">
        <p className="rounded-card border border-line bg-white p-3.5 text-[13px] leading-relaxed text-ink-muted" role="note">
          {t('campus.disclaimer')}{' '}
          <a href={OFFICIAL_SITE} target="_blank" rel="noopener noreferrer" className="font-semibold text-primary hover:underline">
            {t('campus.official')}
          </a>
        </p>

        <section aria-labelledby="campus-contacts" className="rounded-card border border-line bg-white p-4">
          <h2 id="campus-contacts" className="font-display text-[18px] font-bold text-heading">
            {t('campus.contactsTitle')}
          </h2>
          <p className="mt-0.5 text-[12.5px] text-meta">{t('campus.contactsNote')}</p>
          <ul className="mt-3 grid gap-2 sm:grid-cols-2">
            {CAMPUS_CONTACTS.map((c) => {
              const Icon = c.href.startsWith('mailto:') ? Mail : Phone;
              return (
                <li key={c.key}>
                  <a
                    href={c.href}
                    className="flex min-h-[52px] items-center gap-3 rounded-control bg-primary-light/60 px-3 py-2 transition-colors hover:bg-primary-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    <Icon className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
                    <span className="min-w-0">
                      <span className="block text-[13px] text-ink-muted">{t(`campus.contacts.${c.key}`)}</span>
                      <span className="block break-words text-[15px] font-semibold text-heading">{c.value}</span>
                    </span>
                  </a>
                </li>
              );
            })}
          </ul>
        </section>

        <div className="grid gap-4 md:grid-cols-2">
          {CAMPUS_SECTIONS.map(({ key, source }) => {
            const Icon = ICONS[key];
            const items = t(`campus.sections.${key}.items`, { returnObjects: true });
            return (
              <section key={key} aria-labelledby={`campus-${key}`} className="flex flex-col rounded-card border border-line bg-white p-4">
                <h2 id={`campus-${key}`} className="flex items-center gap-2.5 font-display text-[17px] font-bold text-heading">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-tile bg-primary-light text-primary" aria-hidden="true">
                    <Icon className="h-5 w-5" />
                  </span>
                  {t(`campus.sections.${key}.title`)}
                </h2>
                <ul className="mt-3 flex list-disc flex-col gap-1.5 pl-5 text-[14px] leading-snug text-ink marker:text-secondary">
                  {(Array.isArray(items) ? items : []).map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
                <a
                  href={source}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-auto inline-flex items-center gap-1 pt-3 text-[12px] text-meta hover:text-primary hover:underline"
                >
                  {t('campus.source')}: {sourceLabel(source)}
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
              </section>
            );
          })}
        </div>

        <section aria-labelledby="campus-community" className="rounded-card bg-primary-dark p-4 text-white">
          <h2 id="campus-community" className="font-display text-[17px] font-bold">
            {t('campus.communityTitle')}
          </h2>
          <p className="mt-1 text-[14px] text-white/80">{t('campus.communityBody')}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Link
              to="/community?kind=lostfound"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-control bg-white px-3.5 text-[14px] font-semibold text-primary-dark hover:bg-primary-light"
            >
              <SearchCheck className="h-4 w-4" aria-hidden="true" />
              {t('tiles.lostFound')}
            </Link>
            <Link
              to="/community?kind=study"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-control bg-white/12 px-3.5 text-[14px] font-semibold text-white ring-1 ring-white/30 hover:bg-white/20"
            >
              <BookOpen className="h-4 w-4" aria-hidden="true" />
              {t('tiles.study')}
            </Link>
          </div>
        </section>
      </div>
    </>
  );
}
