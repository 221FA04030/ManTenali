import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Section } from '../../../components/ui/Section.jsx';
import { Photo } from '../../../components/ui/Photo.jsx';
import { Skeleton } from '../../../components/ui/Skeleton.jsx';
import { MARKET_PHOTO } from '../../../lib/photos.js';
import { useMarketCategories } from '../../marketplace/api.js';
import { nameOf, offeredCategories } from '../../marketplace/marketUtils.js';
import { SERVICE_TYPES } from '../../businesses/services.js';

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

function RailSkeleton({ count = 4 }) {
  return (
    <div className="flex gap-3 overflow-hidden px-4" aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className={ITEM}>
          <Skeleton className="aspect-square w-full rounded-2xl" />
          <Skeleton className="mx-auto mt-2 h-3 w-3/4" />
        </div>
      ))}
    </div>
  );
}

/** Marketplace categories shown on Home, in this order (only those the marketplace offers). */
const OLX_KEYS = ['bicycles', 'mobiles', 'computers', 'electronics', 'furniture', 'rooms', 'household', 'books'];

/** "Local OLX": the student marketplace's categories; each opens that category's ads. */
export function LocalOlxSection() {
  const { t, i18n } = useTranslation();
  const categories = useMarketCategories();
  const offered = offeredCategories(categories.data);
  const items = OLX_KEYS.map((key) => offered.find((c) => c.key === key))
    .filter((c) => c && MARKET_PHOTO[c.key])
    .map((c) => ({ key: c.key, to: `/marketplace/category/${c.key}`, photo: MARKET_PHOTO[c.key], name: nameOf(c, i18n.language) }));
  // Nothing to show if the categories cannot be loaded: the Marketplace shortcut above still works.
  if (categories.isError || (categories.isSuccess && items.length === 0)) return null;
  return (
    <Section band="line" id="home-olx" title={t('home.olxTitle')} to="/marketplace" className="pb-3">
      {categories.isPending ? <RailSkeleton /> : <PhotoRail label={t('home.olxTitle')} items={items} />}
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
