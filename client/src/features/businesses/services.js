/**
 * The Services screen (/businesses?kind=service): the kinds of help people look
 * for, each a row of the category data. `subs` are subcategory slugs (a provider
 * listed under any of them belongs to the type); `photo` is the licensed photo
 * shown in the round tile and on cards without the provider's own photo. A type
 * none of whose subcategories exist in the data is not shown.
 */
import {
  AirVent,
  Bug,
  Car,
  Droplets,
  GlassWater,
  Hammer,
  Laptop,
  PaintRoller,
  Refrigerator,
  Smartphone,
  Sparkles,
  WashingMachine,
  Wrench,
  Zap,
} from 'lucide-react';
import { SERVICES } from './featureConfig.js';

const VEHICLE_SUBS = SERVICES.groups.find((g) => g.slug === 'vehicles-transport').subs;

export const SERVICE_TYPES = Object.freeze([
  { key: 'electrician', subs: ['electricians'], photo: 'svc-electrician', icon: Zap },
  { key: 'plumbing', subs: ['plumbers'], photo: 'svc-plumbing', icon: Droplets },
  { key: 'ac', subs: ['ac-repair'], photo: 'svc-ac', icon: AirVent },
  { key: 'fridge', subs: ['fridge-repair'], photo: 'svc-fridge', icon: Refrigerator },
  { key: 'washing', subs: ['washing-machine-repair'], photo: 'svc-washing', icon: WashingMachine },
  { key: 'ro', subs: ['ro-purifier-repair'], photo: 'svc-ro', icon: GlassWater },
  { key: 'carpenter', subs: ['carpenters'], photo: 'svc-carpenter', icon: Hammer },
  { key: 'painter', subs: ['painters'], photo: 'svc-painter', icon: PaintRoller },
  { key: 'cleaning', subs: ['house-cleaning'], photo: 'svc-cleaning', icon: Sparkles },
  { key: 'pest', subs: ['pest-control'], photo: 'svc-pest', icon: Bug },
  {
    key: 'computer',
    subs: ['computer-laptop-repair', 'computer-services'],
    photo: 'svc-computer',
    icon: Laptop,
  },
  { key: 'mobile', subs: ['mobile-repair'], photo: 'svc-mobile', icon: Smartphone },
  { key: 'vehicle', subs: VEHICLE_SUBS, photo: 'svc-mechanic', icon: Car },
  {
    key: 'other',
    subs: ['tv-electronics-repair', 'repairs', 'locksmiths', 'other-repairs'],
    photo: 'svc-other',
    icon: Wrench,
  },
]);

/** Filter chips: one at a time. `params` is what each adds to the list request. */
export const SERVICE_CHIPS = Object.freeze([
  { key: 'all', params: {} },
  { key: 'verified', params: { isVerified: 'true' } },
  { key: 'top', params: { sort: 'rating' } },
  { key: 'popular', params: { sort: 'popular' } },
]);

/**
 * Types present in the category tree, each with the ids of its subcategories:
 * [{ ...type, ids: [id], slugs: Set }]. Subcategories are looked up anywhere in the tree.
 */
export function serviceTypes(tree) {
  const bySlug = new Map();
  for (const main of tree)
    for (const c of main.children ?? []) if (!bySlug.has(c.slug)) bySlug.set(c.slug, c);
  return SERVICE_TYPES.map((type) => {
    const found = type.subs.map((s) => bySlug.get(s)).filter(Boolean);
    return found.length
      ? { ...type, ids: found.map((c) => c.id), slugs: new Set(found.map((c) => c.slug)) }
      : null;
  }).filter(Boolean);
}

/** The type a provider belongs to (by its subcategory), for its fallback photo. */
export function typeOf(business, types) {
  const slug = business.subcategory?.slug;
  return (slug && types.find((t) => t.slugs.has(slug))) || null;
}

/** "08:00" -> "8:00 AM" (or the Telugu form). */
export function clockLabel(hhmm, lang = 'en') {
  const [h, m] = String(hhmm).split(':').map(Number);
  const d = new Date(Date.UTC(2026, 0, 1, h, m));
  return new Intl.DateTimeFormat(lang === 'te' ? 'te-IN' : 'en-IN', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZone: 'UTC',
  })
    .format(d)
    .toUpperCase();
}

/** Short weekday name for 0 (Sunday) .. 6. */
export function dayLabel(day, lang = 'en') {
  const d = new Date(Date.UTC(2026, 10, 22 + day)); // 2026-11-22 is a Sunday
  return new Intl.DateTimeFormat(lang === 'te' ? 'te-IN' : 'en-IN', {
    weekday: 'short',
    timeZone: 'UTC',
  }).format(d);
}

/**
 * The open / closed line on a card: { tone: 'open' | 'closed' | 'unknown', text }.
 * Uses the server's isOpenNow, closesAt and nextOpen (all in IST).
 */
export function openStatus(b, t, lang) {
  if (b.isOpenNow === true) {
    return {
      tone: 'open',
      text: b.closesAt
        ? t('svc.openUntil', { time: clockLabel(b.closesAt, lang) })
        : t('business.openNow'),
    };
  }
  if (b.isOpenNow === false) {
    const n = b.nextOpen;
    if (!n) return { tone: 'closed', text: t('business.closedNow') };
    const time = clockLabel(n.time, lang);
    if (n.inDays === 0) return { tone: 'closed', text: t('svc.opensAt', { time }) };
    if (n.inDays === 1) return { tone: 'closed', text: t('svc.opensTomorrow', { time }) };
    return { tone: 'closed', text: t('svc.opensOn', { day: dayLabel(n.day, lang), time }) };
  }
  return { tone: 'unknown', text: t('business.hoursUnknown') };
}
