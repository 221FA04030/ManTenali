import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Section } from '../../../components/ui/Section.jsx';
import { Photo } from '../../../components/ui/Photo.jsx';
import { SERVICE_TYPES } from '../../businesses/services.js';
import { HOME_FOOD } from '../../food/food.js';

/** Card width: three and a bit on a phone (so the row reads as scrollable), fixed on wider screens. */
const ITEM = 'w-[29%] min-w-[96px] max-w-[148px] shrink-0 snap-start sm:w-[132px] lg:w-[148px]';

/** A sideways row of photo cards: a framed, rounded photo and the name below. */
function PhotoRail({ label, items }) {
  return (
    <ul aria-label={label} className="no-scrollbar flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto scroll-smooth px-4 pb-1 sm:gap-4">
      {items.map((it) => (
        <li key={it.key} className={ITEM}>
          <Link
            to={it.to}
            className="group flex flex-col items-center gap-2 rounded-2xl text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
          >
            <span className="block w-full rounded-2xl bg-white p-1.5 shadow-card ring-1 ring-line transition duration-200 group-hover:-translate-y-0.5 group-hover:ring-primary/40 group-active:scale-[0.97]">
              <Photo name={it.photo} sizes="(min-width: 1024px) 148px, (min-width: 640px) 132px, 30vw" className="aspect-square w-full rounded-xl bg-gray-100" />
            </span>
            <span className="line-clamp-2 w-full px-0.5 text-[12.5px] font-semibold leading-tight text-heading group-hover:text-primary-dark">{it.name}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/**
 * Local OLX on Home: second-hand things students and townspeople sell, each opening its marketplace
 * category (bikes and cars: the vehicle type chosen). Hostels and rentals are not here: they have
 * their own Home shortcuts and screens.
 */
const OLX_ITEMS = [
  { key: 'bikes', to: '/marketplace/category/vehicles?subcategory=motorcycles', photo: 'mk-bikes' },
  { key: 'cars', to: '/marketplace/category/vehicles?subcategory=cars', photo: 'mk-cars' },
  { key: 'mobiles', to: '/marketplace/category/mobiles', photo: 'mk-mobiles' },
  { key: 'electronics', to: '/marketplace/category/electronics', photo: 'mk-electronics' },
  { key: 'furniture', to: '/marketplace/category/furniture', photo: 'mk-furniture' },
  { key: 'appliances', to: '/marketplace/category/household', photo: 'mk-appliances' },
];

/** "Local OLX": photo cards for the main second-hand categories; See all opens the Marketplace. */
export function LocalOlxSection() {
  const { t } = useTranslation();
  const items = OLX_ITEMS.map((it) => ({ ...it, name: t(`home.olxItems.${it.key}`) }));
  return (
    <Section band="line" id="home-olx" title={t('home.olxTitle')} to="/marketplace" className="pb-3">
      <PhotoRail label={t('home.olxTitle')} items={items} />
    </Section>
  );
}

/**
 * "Food & Drinks": the seven food categories as photo cards in the same style as Local OLX; each
 * opens its list of real places (/food/<key>); See all opens the Food & Drinks screen.
 */
export function FoodDrinksSection() {
  const { t } = useTranslation();
  const items = HOME_FOOD.map((c) => ({ key: c.key, to: `/food/${c.key}`, photo: c.photo, name: t(`food.home.${c.key}`) }));
  return (
    <Section band="line" id="home-food" title={t('tiles.food')} to="/food" className="pb-3">
      <PhotoRail label={t('tiles.food')} items={items} />
    </Section>
  );
}

/** Service types on Home, in this order (keys of SERVICE_TYPES). */
const SERVICE_KEYS = ['ac', 'ro', 'fridge', 'electrician', 'plumbing', 'carpenter', 'painter', 'washing'];

/** "Home Repairs & Services": each opens the Services screen with that type chosen. */
export function HomeServicesSection() {
  const { t } = useTranslation();
  const items = SERVICE_KEYS.map((key) => SERVICE_TYPES.find((s) => s.key === key)).map((s) => ({
    key: s.key,
    to: `/businesses?kind=service&type=${s.key}`,
    photo: s.photo,
    name: t(`home.serviceTypes.${s.key}`),
  }));
  return (
    <Section band="line" id="home-services" title={t('home.servicesTitle')} to="/businesses?kind=service" className="pb-3">
      <PhotoRail label={t('home.servicesTitle')} items={items} />
    </Section>
  );
}
