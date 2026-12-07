/**
 * The app's photographs: real, licence-checked photos from Wikimedia Commons,
 * cropped 4:3 and stored as WebP at 480 and 960 px. Authors and licences are in assets/photos/credits.json and listed on
 * the About page. A photo is chosen by what the screen is about (a feature, a
 * Marketplace category, a health type); listings and posts never get a stand-in
 * photo of their own.
 */
import credits from '../assets/photos/credits.json';

const files = import.meta.glob('../assets/photos/*.webp', { eager: true, import: 'default' });
// Campus banners (assets/campus/README.md): an authorized Vignan photograph `<key>-480.webp` +
// `<key>-960.webp` is used when present; otherwise the abstract `<key>.svg` banner art stands in.
const campusFiles = import.meta.glob('../assets/campus/*.{webp,svg}', { eager: true, import: 'default' });

export const PHOTO_CREDITS = credits;

/** { src, srcSet, credit } for a photo key, or null if there is no such photo. */
export function photo(key) {
  if (key?.startsWith('campus-')) return campusPhoto(key);
  const small = files[`../assets/photos/${key}-480.webp`];
  const large = files[`../assets/photos/${key}-960.webp`];
  if (!small || !large) return null;
  return { src: large, srcSet: `${small} 480w, ${large} 960w`, credit: credits.find((c) => c.key === key) ?? null };
}

/** Home feature shortcuts and feature landing pages (keys from config/features.js). */
export const FEATURE_PHOTO = Object.freeze({
  marketplace: 'mk-others',
  community: 'campus-culture',
  news: 'campus-academics',
  opportunities: 'campus-innovation',
  announcements: 'campus-main',
  services: 'svc-mechanic',
  offers: 'offers',
  healthMedical: 'health-hospital',
  events: 'campus-culture',
  educationCat: 'campus-library',
});

/** Directory landing pages, by main category slug. */
export const CATEGORY_PHOTO = Object.freeze({
  'health-medical': 'health-hospital',
  education: 'campus-library',
});

/** Marketplace categories (keys from GET /marketplace/categories). */
export const MARKET_PHOTO = Object.freeze({
  electronics: 'mk-electronics',
  properties: 'mk-properties',
  animals: 'mk-animals',
  vehicles: 'mk-vehicles',
  furniture: 'mk-furniture',
  agriculture: 'mk-agriculture',
  fashion: 'mk-fashion',
  services: 'mk-services',
  others: 'mk-others',
});

/** Campus banner keys, in Home showcase order (each section of the app gets its own). */
export const CAMPUS_SCENES = Object.freeze(['campus-main', 'campus-academics', 'campus-library', 'campus-innovation', 'campus-culture', 'campus-sports']);

/** { src, srcSet?, credit, isArt } for a campus banner: the photograph when one was added, else the art. */
function campusPhoto(key) {
  const small = campusFiles[`../assets/campus/${key}-480.webp`];
  const large = campusFiles[`../assets/campus/${key}-960.webp`];
  if (small && large) return { src: large, srcSet: `${small} 480w, ${large} 960w`, credit: credits.find((c) => c.key === key) ?? null, isArt: false };
  const art = campusFiles[`../assets/campus/${key}.svg`];
  return art ? { src: art, srcSet: undefined, credit: null, isArt: true } : null;
}
