import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { iconFor, nameOf } from '../marketUtils.js';
import { Skeleton } from '../../../components/ui/Skeleton.jsx';
import { Photo } from '../../../components/ui/Photo.jsx';
import { MARKET_PHOTO } from '../../../lib/photos.js';

/**
 * The nine Marketplace categories as photo tiles: a real photo of the thing (a
 * phone shop, buffaloes, a tractor in a paddy field) with the name under it.
 * 3 columns on phones, more on wide screens. A category without a photo shows
 * its icon in the same box.
 */
export function MarketplaceCategories({ categories, loading }) {
  const { t, i18n } = useTranslation();
  if (loading) {
    return (
      <div className="grid grid-cols-3 gap-3 sm:grid-cols-5 lg:grid-cols-9" aria-busy="true">
        {Array.from({ length: 9 }, (_, i) => (
          <Skeleton key={i} className="aspect-[4/3] rounded-tile" />
        ))}
      </div>
    );
  }
  return (
    <ul className="grid grid-cols-3 gap-x-2.5 gap-y-3.5 sm:grid-cols-5 lg:grid-cols-9" aria-label={t('market.categoriesTitle')}>
      {(categories?.categories ?? []).map((c) => {
        const Icon = iconFor(c);
        const pic = MARKET_PHOTO[c.key];
        return (
          <li key={c.key}>
            <Link
              to={`/marketplace/category/${c.key}`}
              className="group flex h-full flex-col gap-1.5 rounded-tile focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
            >
              {pic ? (
                <Photo name={pic} sizes="(min-width: 1024px) 120px, (min-width: 640px) 20vw, 33vw" className="aspect-[4/3] w-full rounded-tile" imgClassName="transition-transform duration-300 group-hover:scale-[1.04]" />
              ) : (
                <span className="flex aspect-[4/3] w-full items-center justify-center rounded-tile bg-primary-light text-primary">
                  <Icon className="h-7 w-7" strokeWidth={1.8} aria-hidden="true" />
                </span>
              )}
              <span className="px-0.5 text-[12.5px] font-semibold leading-tight text-heading group-hover:text-primary-dark">{nameOf(c, i18n.language)}</span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
