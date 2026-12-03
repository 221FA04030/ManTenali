import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { iconFor, nameOf } from '../marketUtils.js';
import { Skeleton } from '../../../components/ui/Skeleton.jsx';

/** The nine Marketplace categories as icon tiles (3 columns on phones, more on wide screens). */
export function MarketplaceCategories({ categories, loading }) {
  const { t, i18n } = useTranslation();
  if (loading) {
    return (
      <div className="grid grid-cols-3 gap-3 sm:grid-cols-5 lg:grid-cols-9" aria-busy="true">
        {Array.from({ length: 9 }, (_, i) => (
          <Skeleton key={i} className="h-[92px] rounded-2xl" />
        ))}
      </div>
    );
  }
  return (
    <ul className="grid grid-cols-3 gap-3 sm:grid-cols-5 lg:grid-cols-9" aria-label={t('market.categoriesTitle')}>
      {(categories?.categories ?? []).map((c) => {
        const Icon = iconFor(c);
        return (
          <li key={c.key}>
            <Link
              to={`/marketplace/category/${c.key}`}
              className="flex h-full min-h-[92px] flex-col items-center justify-center gap-2 rounded-2xl bg-white p-2 text-center shadow-soft ring-1 ring-black/[0.05] transition-colors hover:bg-primary-light/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-primary-light text-primary">
                <Icon className="h-6 w-6" strokeWidth={1.8} aria-hidden="true" />
              </span>
              <span className="text-[12px] font-semibold leading-tight text-heading">{nameOf(c, i18n.language)}</span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
