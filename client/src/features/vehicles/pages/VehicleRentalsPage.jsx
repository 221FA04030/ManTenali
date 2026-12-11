import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowRight, ChevronLeft, Plus } from 'lucide-react';
import { Photo } from '../../../components/ui/Photo.jsx';
import { usePageTitle } from '../../../lib/usePageTitle.js';
import { cn } from '../../../lib/cn.js';
import { postRentalPath, RENTALS } from '../vehicles.js';
import { canGoBackInApp } from '../../../lib/useGoBack.js';

const focusRing = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2';

/**
 * The two choices on the Bike & Car Rentals screen (same look as Hostels & Rentals): each a large
 * photo card opening its own list, with its types as shortcuts straight to that type.
 */
const OPTIONS = [
  { kind: 'bikes', ...RENTALS.bikes, tone: 'from-[#1e2a5a]/90 via-[#1e2a5a]/45', badge: 'bg-primary-light text-primary-dark', types: ['motorcycles', 'scooters'] },
  { kind: 'cars', ...RENTALS.cars, tone: 'from-[#0b3a2e]/90 via-[#0b3a2e]/45', badge: 'bg-emerald-50 text-emerald-800', types: [] },
];

function OptionCard({ option: o }) {
  const { t } = useTranslation();
  const Icon = o.icon;
  return (
    <section aria-labelledby={`vr-${o.kind}`} className="flex min-w-0 flex-col overflow-hidden rounded-card bg-white shadow-card ring-1 ring-line">
      <Link to={o.to} className={cn('group relative block', focusRing)}>
        <Photo name={o.photo} eager sizes="(min-width: 768px) 560px, 100vw" className="aspect-[16/10] w-full bg-gray-100" imgClassName="transition-transform duration-500 group-hover:scale-[1.04]" />
        <span className={cn('absolute inset-0 bg-gradient-to-t to-transparent', o.tone)} aria-hidden="true" />
        <span className="absolute inset-x-0 bottom-0 flex items-end gap-3 p-4">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/95 text-primary shadow-card">
            <Icon className="h-[22px] w-[22px]" aria-hidden="true" />
          </span>
          <span className="min-w-0 flex-1">
            <span id={`vr-${o.kind}`} className="block font-display text-[22px] font-bold leading-tight text-white">
              {t(`vehicles.landing.${o.kind}.title`)}
            </span>
            <span className="mt-0.5 block text-[13px] font-medium leading-snug text-white/90">{t(`vehicles.landing.${o.kind}.body`)}</span>
          </span>
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white text-heading transition-transform group-hover:translate-x-0.5" aria-hidden="true">
            <ArrowRight className="h-5 w-5" />
          </span>
        </span>
      </Link>
      <div className="flex flex-1 flex-col gap-3 p-4">
        {o.types.length > 0 && (
        <ul className="flex flex-wrap gap-2" aria-label={t('vehicles.typesLabel')}>
          {o.types.map((type) => (
            <li key={type}>
              <Link
                to={`${o.to}?type=${type}`}
                className={cn('inline-flex min-h-[36px] items-center rounded-full px-3.5 text-[13px] font-semibold transition-colors hover:brightness-95', o.badge, focusRing)}
              >
                {t(`vehicles.types.${type}`)}
              </Link>
            </li>
          ))}
        </ul>
        )}
        <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-1">
          <Link to={o.to} className={cn('inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-primary px-5 text-[14px] font-bold text-white hover:bg-primary-dark', focusRing)}>
            {t(`vehicles.landing.${o.kind}.browse`)}
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
          <Link to={postRentalPath(o.kind)} className={cn('inline-flex min-h-[44px] items-center gap-1 rounded-full px-2 text-[13px] font-semibold text-primary hover:underline', focusRing)}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            {t(`vehicles.post.title_${o.kind}`)}
          </Link>
        </div>
      </div>
    </section>
  );
}

/** /vehicle-rentals: Bike & Car Rentals (the Home shortcut); choose Bike Rentals or Car Rentals. */
export default function VehicleRentalsPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  usePageTitle(t('vehicles.landing.title'));
  return (
    <>
      <header className="sticky top-0 z-30 border-b border-line bg-white/95 pt-[max(env(safe-area-inset-top),6px)] backdrop-blur supports-[backdrop-filter]:bg-white/90">
        <div className="page-wide flex min-h-[56px] items-center gap-1 px-2 sm:px-4">
          <button
            type="button"
            onClick={() => (canGoBackInApp() ? navigate(-1) : navigate('/'))}
            aria-label={t('nav.back')}
            className={cn('flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-heading transition-colors hover:bg-primary-light', focusRing)}
          >
            <ChevronLeft className="h-6 w-6" aria-hidden="true" />
          </button>
          <h1 className="min-w-0 flex-1 truncate text-center font-display text-[19px] font-bold tracking-[-0.01em] text-heading">{t('vehicles.landing.title')}</h1>
          <span className="w-11 shrink-0" aria-hidden="true" />
        </div>
      </header>
      <div className="page-wide flex flex-col gap-4 px-4 pb-8 pt-4">
        <p className="text-[14px] leading-relaxed text-meta">{t('vehicles.landing.intro')}</p>
        <div className="grid gap-4 md:grid-cols-2 md:gap-5">
          {OPTIONS.map((o) => (
            <OptionCard key={o.kind} option={o} />
          ))}
        </div>
      </div>
    </>
  );
}
