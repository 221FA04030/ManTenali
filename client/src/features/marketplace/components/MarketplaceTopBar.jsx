import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ClipboardList, Heart, Menu } from 'lucide-react';
import { useMenu } from '../../../app/MenuContext.jsx';
import { BrandMark } from '../../../components/ui/BrandMark.jsx';
import { usePageTitle } from '../../../lib/usePageTitle.js';
import { MarketplaceSearch } from './MarketplaceSearch.jsx';

const iconBtn =
  'flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-heading transition-colors hover:bg-primary-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary';

/**
 * OLX header: menu, the ManaVignan OLX mark, wishlist and my ads; the search box. Compact and white, so the ads start high on a phone.
 * `search` ({ value, onSearch, resetKey }): search on this screen instead of opening another one.
 */
export function MarketplaceTopBar({ search }) {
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
        <MarketplaceSearch key={search?.resetKey} className="px-2" defaultValue={search?.value ?? ''} onSearch={search?.onSearch} />
      </div>
    </header>
  );
}
