/**
 * The app's photographs: real, licence-checked photos from Wikimedia Commons
 * (Tenali itself where possible), cropped 4:3 and stored as WebP at 480 and
 * 960 px. Authors and licences are in assets/photos/credits.json and listed on
 * the About page. A photo is chosen by what the screen is about (a feature, a
 * Marketplace category, a health type); listings and posts never get a stand-in
 * photo of their own.
 */
import credits from '../assets/photos/credits.json';

const files = import.meta.glob('../assets/photos/*.webp', { eager: true, import: 'default' });

export const PHOTO_CREDITS = credits;

/** { src, srcSet, credit } for a photo key, or null if there is no such photo. */
export function photo(key) {
  const small = files[`../assets/photos/${key}-480.webp`];
  const large = files[`../assets/photos/${key}-960.webp`];
  if (!small || !large) return null;
  return { src: large, srcSet: `${small} 480w, ${large} 960w`, credit: credits.find((c) => c.key === key) ?? null };
}

/** Home feature shortcuts and feature landing pages (keys from config/features.js). */
export const FEATURE_PHOTO = Object.freeze({
  marketplace: 'mk-others',
  community: 'community',
  news: 'news',
  services: 'svc-mechanic',
  offers: 'offers',
  healthMedical: 'health-hospital',
  events: 'events',
  educationCat: 'education',
  hotels: 'hotels',
});

/** Directory landing pages, by main category slug. */
export const CATEGORY_PHOTO = Object.freeze({
  'health-medical': 'health-hospital',
  education: 'education',
  'hotels-stay': 'hotels',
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

/** Tenali scenes for the Home masthead, in order. */
export const TENALI_SCENES = Object.freeze(['tenali-station', 'tenali-gandhi-chowk', 'tenali-gopuram', 'tenali-bose-road', 'tenali-fields']);
