import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { iconFor, nameOf, offeredCategories } from '../marketUtils.js';
import { Skeleton } from '../../../components/ui/Skeleton.jsx';
import { Photo } from '../../../components/ui/Photo.jsx';
import { MARKET_PHOTO } from '../../../lib/photos.js';

const GRID = 'grid grid-cols-3 gap-x-2 gap-y-3 min-[380px]:grid-cols-4 sm:grid-cols-6 lg:gap-x-3';

/**
 * The twelve student categories as photo tiles (licensed photographs of the kind of
 * thing, credited on the About page; never presented as someone's ad). Each opens
 * its ads. Older town categories are not shown.
 */
export function MarketplaceCategories({ categories, loading }) {
  const { t, i18n } = useTranslation();
  if (loading) {
    return (
      <div className={GRID} aria-busy="true">
        {Array.from({ length: 12 }, (_, i) => (
          <Skeleton key={i} className="aspect-square rounded-tile lg:aspect-[4/3]" />
        ))}
      </div>
    );
  }
  return (
    <ul className={GRID} aria-label={t('market.categoriesTitle')}>
      {offeredCategories(categories).map((c) => {
        const Icon = iconFor(c);
        const pic = MARKET_PHOTO[c.key];
        return (
          <li key={c.key} className="min-w-0">
            <Link
              to={`/marketplace/category/${c.key}`}
              className="group flex h-full flex-col items-center gap-1.5 rounded-tile text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
            >
              {pic ? (
                <Photo
                  name={pic}
                  sizes="(min-width: 1024px) 180px, (min-width: 640px) 16vw, (min-width: 380px) 25vw, 33vw"
                  className="aspect-square w-full rounded-tile bg-gray-100 ring-1 ring-black/5 lg:aspect-[4/3]"
                  imgClassName="transition-transform duration-300 group-hover:scale-[1.05]"
                />
              ) : (
                <span className="flex aspect-square w-full items-center justify-center rounded-tile bg-primary-light text-primary">
                  <Icon className="h-7 w-7" strokeWidth={1.8} aria-hidden="true" />
                </span>
              )}
              <span className="line-clamp-2 w-full px-0.5 text-[12px] font-semibold leading-tight text-heading group-hover:text-primary-dark">{nameOf(c, i18n.language)}</span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
