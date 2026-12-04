import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ChevronLeft, ClipboardList, MapPin } from 'lucide-react';
import { usePageTitle } from '../../../lib/usePageTitle.js';

const iconBtn =
  'flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-primary-dark transition-colors hover:bg-primary-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary';

/** White Marketplace header: back, title, the person's place, and a link to their ads. */
export function MarketplaceHeader({ title, area, subtitle, back = true, children }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  usePageTitle(title);
  return (
    <header className="border-b border-line bg-white pt-[max(env(safe-area-inset-top),6px)]">
      <div className="page-wide flex items-center gap-1 px-2 py-1">
        {back && (
          <button type="button" onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/'))} aria-label={t('nav.back')} className={iconBtn}>
            <ChevronLeft className="h-6 w-6" aria-hidden="true" />
          </button>
        )}
        <div className="min-w-0 flex-1 px-1">
          <h1 className="truncate text-[17px] font-bold leading-tight text-heading">{title}</h1>
          {/* A chosen area is shown (it filters the ads); otherwise the page's own subtitle. */}
          {area || !subtitle ? (
            <p className="flex items-center gap-1 truncate text-[12.5px] leading-snug text-meta">
              <MapPin className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
              {area ? t('market.areaTenali', { area }) : t('market.tenali')}
            </p>
          ) : (
            <p className="truncate text-[12.5px] leading-snug text-meta">{subtitle}</p>
          )}
        </div>
        <Link to="/marketplace/my-listings" className={iconBtn} aria-label={t('market.myAds')}>
          <ClipboardList className="h-5 w-5" aria-hidden="true" />
        </Link>
      </div>
      {children && <div className="page-wide px-4 pb-3 pt-1">{children}</div>}
    </header>
  );
}
