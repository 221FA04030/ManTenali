import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowRight, ChevronLeft, CupSoda, MapPin, Search, Store, UtensilsCrossed } from 'lucide-react';
import { useLocationContext } from '../../../app/providers/LocationProvider.jsx';
import { Photo } from '../../../components/ui/Photo.jsx';
import { usePageTitle } from '../../../lib/usePageTitle.js';
import { cn } from '../../../lib/cn.js';
import { FOOD_BANNER_PHOTO, FOOD_TYPES, useFoodTypeCounts } from '../food.js';

const focusRing = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2';

/** One food type: a large photo with its name, a short line and (when there are any) how many places serve it. */
function TypeCard({ type, count, eager }) {
  const { t } = useTranslation();
  const name = t(`food.types.${type.key}.name`);
  return (
    <li className="min-w-0">
      <Link
        to={`/food/${type.key}`}
        aria-label={[name, count > 0 ? t('food.places', { count }) : null, t(`food.types.${type.key}.desc`)].filter(Boolean).join(', ')}
        className={cn(
          'group relative block overflow-hidden rounded-[20px] bg-gray-100 shadow-card ring-1 ring-black/[0.04] transition duration-200 hover:-translate-y-0.5 hover:shadow-lg active:scale-[0.98]',
          focusRing,
        )}
      >
        <Photo
          name={type.photo}
          alt={t(`food.types.${type.key}.alt`)}
          eager={eager}
          sizes="(min-width: 1024px) 240px, (min-width: 640px) 30vw, 46vw"
          className="aspect-[4/5] w-full sm:aspect-[5/6]"
          imgClassName="transition-transform duration-500 group-hover:scale-[1.06]"
        />
        <span className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent" aria-hidden="true" />
        {count > 0 && (
          <span className="absolute right-2 top-2 rounded-full bg-white/95 px-2 py-0.5 text-[11px] font-bold text-heading shadow-sm">
            {t('food.places', { count })}
          </span>
        )}
        <span className="absolute inset-x-0 bottom-0 flex flex-col gap-0.5 p-3">
          <span className="font-display text-[16px] font-bold leading-tight text-white sm:text-[17px]">{name}</span>
          <span className="line-clamp-2 text-[11.5px] leading-snug text-white/85 sm:text-[12.5px]">{t(`food.types.${type.key}.desc`)}</span>
        </span>
      </Link>
    </li>
  );
}

function TypeSection({ id, icon: Icon, title, types, counts, eagerFirst }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <h2 id={id} className="flex items-center gap-2 font-display text-[18px] font-bold text-heading">
        <Icon className="h-5 w-5 text-primary" aria-hidden="true" />
        {title}
      </h2>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
        {types.map((type, i) => (
          <TypeCard key={type.key} type={type} count={counts?.[type.key] ?? 0} eager={eagerFirst && i < 2} />
        ))}
      </ul>
    </section>
  );
}

/**
 * /food: Food & Drinks. A banner, search, then what people eat and drink in Tenali as photo
 * cards (food, then drinks); each opens the places that serve it. Counts come from published
 * listings only. Restaurants, bakeries and juice shops add their place from here.
 */
export default function FoodPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { area } = useLocationContext();
  const counts = useFoodTypeCounts();
  const [q, setQ] = useState('');
  usePageTitle(t('food.title'));
  const search = (e) => {
    e.preventDefault();
    const v = q.trim();
    navigate(v ? `/food/all?q=${encodeURIComponent(v)}` : '/food/all');
  };
  return (
    <>
      <header className="sticky top-0 z-30 border-b border-line bg-white/95 pt-[max(env(safe-area-inset-top),6px)] backdrop-blur supports-[backdrop-filter]:bg-white/90">
        <div className="page-wide flex min-h-[60px] items-center gap-1 px-2 sm:px-4">
          <button
            type="button"
            onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/'))}
            aria-label={t('nav.back')}
            className={cn('flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-heading transition-colors hover:bg-primary-light', focusRing)}
          >
            <ChevronLeft className="h-6 w-6" aria-hidden="true" />
          </button>
          <div className="min-w-0 flex-1">
            <h1 className="truncate font-display text-[19px] font-bold leading-tight tracking-[-0.01em] text-heading">{t('food.title')}</h1>
            <p className="truncate text-[12.5px] text-meta">{t('food.subtitle')}</p>
          </div>
          <span className="inline-flex max-w-[40%] shrink-0 items-center gap-1 rounded-full bg-primary-light px-2.5 py-1 text-[12px] font-semibold text-primary-dark">
            <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">{area || t('food.allTenali')}</span>
          </span>
        </div>
      </header>

      <div className="page-wide flex flex-col gap-6 px-4 pb-10 pt-4">
        {/* Banner: a real food photo with the invitation and a way in. */}
        <section aria-labelledby="food-banner" className="relative overflow-hidden rounded-[24px] bg-gray-900 shadow-card">
          <Photo name={FOOD_BANNER_PHOTO} alt={t('food.bannerAlt')} eager sizes="(min-width: 1024px) 1000px, 100vw" className="absolute inset-0 h-full w-full" />
          <span className="absolute inset-0 bg-gradient-to-r from-black/80 via-black/50 to-black/10" aria-hidden="true" />
          <div className="relative flex min-h-[190px] flex-col justify-end gap-2 p-5 sm:min-h-[240px] sm:p-7">
            <h2 id="food-banner" className="max-w-md font-display text-[24px] font-bold leading-tight text-white sm:text-[30px]">
              {t('food.bannerTitle')}
            </h2>
            <p className="max-w-md text-[14px] text-white/90 sm:text-[15px]">{t('food.bannerBody')}</p>
            <Link
              to="/food/all"
              className={cn('mt-1 inline-flex min-h-[44px] items-center gap-1.5 self-start rounded-full bg-white px-5 text-[14px] font-bold text-heading hover:bg-primary-light', focusRing)}
            >
              {t('food.exploreAll')}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </section>

        <form role="search" onSubmit={search} className="relative">
          <label htmlFor="food-search" className="sr-only">
            {t('food.searchLabel')}
          </label>
          <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-meta" aria-hidden="true" />
          <input
            id="food-search"
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t('food.searchPlaceholder')}
            enterKeyHint="search"
            className="h-12 w-full rounded-full border border-line bg-white pl-12 pr-4 text-[15px] text-heading shadow-sm placeholder:text-meta focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/30"
          />
        </form>

        <TypeSection id="food-food" icon={UtensilsCrossed} title={t('food.foodTitle')} types={FOOD_TYPES.filter((x) => x.group === 'food')} counts={counts.data} eagerFirst />
        <TypeSection id="food-drinks" icon={CupSoda} title={t('food.drinksTitle')} types={FOOD_TYPES.filter((x) => x.group === 'drinks')} counts={counts.data} />

        <section className="flex flex-col items-start gap-3 rounded-card bg-primary-light/60 p-5 ring-1 ring-primary/10 sm:flex-row sm:items-center">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-white text-primary shadow-sm">
            <Store className="h-6 w-6" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="text-[16px] font-bold text-heading">{t('food.ownerTitle')}</h2>
            <p className="text-[13.5px] text-meta">{t('food.ownerBody')}</p>
          </div>
          <Link to="/manage/new?category=food" className={cn('inline-flex min-h-[44px] items-center rounded-full bg-primary px-5 text-[14px] font-bold text-white hover:bg-primary-dark', focusRing)}>
            {t('food.addListing')}
          </Link>
        </section>
      </div>
    </>
  );
}
