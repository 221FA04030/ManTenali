import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Check, ChevronDown, ClipboardList, Heart, MapPin, Menu } from 'lucide-react';
import { useMenu } from '../../../app/MenuContext.jsx';
import { useLocationContext } from '../../../app/providers/LocationProvider.jsx';
import { BrandMark } from '../../../components/ui/BrandMark.jsx';
import { Modal } from '../../../components/ui/Modal.jsx';
import { TENALI_AREAS } from '../../../config/areas.js';
import { usePageTitle } from '../../../lib/usePageTitle.js';
import { cn } from '../../../lib/cn.js';
import { MarketplaceSearch } from './MarketplaceSearch.jsx';

const iconBtn =
  'flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-heading transition-colors hover:bg-primary-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary';

/** "Vignan University" or the chosen campus place; tapping it picks another (the same place as everywhere in the app). */
export function LocationPicker({ className }) {
  const { t } = useTranslation();
  const { area, setArea } = useLocationContext();
  const [open, setOpen] = useState(false);
  const choose = (a) => {
    setArea(a);
    setOpen(false);
  };
  const option = (value, label) => (
    <li key={value || 'all'}>
      <button
        type="button"
        onClick={() => choose(value)}
        aria-pressed={area === value}
        className="flex min-h-tap w-full items-center justify-between gap-3 rounded-xl px-3 text-left text-[15px] text-heading hover:bg-primary-light/60"
      >
        {label}
        {area === value && <Check className="h-4 w-4 text-primary" aria-hidden="true" />}
      </button>
    </li>
  );
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-label={t('market.top.locationLabel', { place: area || t('market.top.university') })}
        className={cn(
          'inline-flex min-h-[36px] max-w-full items-center gap-1 rounded-full px-1 text-[13px] font-semibold text-heading hover:text-primary-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
          className,
        )}
      >
        <MapPin className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
        <span className="truncate">{area ? t('market.areaTenali', { area }) : t('market.top.university')}</span>
        <ChevronDown className="h-4 w-4 shrink-0 text-meta" aria-hidden="true" />
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title={t('market.top.chooseLocation')}>
        <ul className="flex flex-col gap-1">
          {option('', t('market.top.wholeCampus'))}
          {TENALI_AREAS.map((a) => option(a, a))}
        </ul>
      </Modal>
    </>
  );
}

/**
 * Marketplace home header: menu, the ManaVignan mark, wishlist and my ads; the campus
 * place; the search box. Compact and white, so the ads start high on a phone.
 */
export function MarketplaceTopBar() {
  const { t } = useTranslation();
  const { openMenu } = useMenu();
  usePageTitle(t('market.title'));
  return (
    <header className="border-b border-line bg-white pt-[max(env(safe-area-inset-top),6px)]">
      <div className="page-wide flex flex-col gap-1.5 px-2 pb-3 sm:px-4">
        <div className="flex items-center gap-1">
          <button type="button" onClick={openMenu} aria-label={t('menu.open')} className={iconBtn}>
            <Menu className="h-6 w-6" aria-hidden="true" />
          </button>
          <Link to="/marketplace" className="flex min-w-0 flex-1 items-center gap-2 rounded-lg px-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary-dark text-white">
              <BrandMark className="h-4 w-4" />
            </span>
            <span className="flex min-w-0 flex-col leading-none">
              <span className="truncate font-display text-[17px] font-bold tracking-[-0.01em] text-heading">ManaVignan</span>
              <span className="truncate text-[11.5px] font-semibold text-primary">{t('market.title')}</span>
            </span>
          </Link>
          <Link to="/marketplace/favourites" className={iconBtn} aria-label={t('market.top.wishlist')}>
            <Heart className="h-[22px] w-[22px]" aria-hidden="true" />
          </Link>
          <Link to="/marketplace/my-listings" className={iconBtn} aria-label={t('market.myAds')}>
            <ClipboardList className="h-[22px] w-[22px]" aria-hidden="true" />
          </Link>
        </div>
        <div className="px-2">
          <LocationPicker />
        </div>
        <MarketplaceSearch className="px-2" />
      </div>
    </header>
  );
}
