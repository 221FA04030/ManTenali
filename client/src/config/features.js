import { BedDouble, BookOpen, Briefcase, CalendarDays, GraduationCap, HeartPulse, MapPinned, Megaphone, Newspaper, SearchCheck, ShoppingBag, Ticket, Users, UtensilsCrossed, Wrench } from 'lucide-react';
import { isComingSoon } from './comingSoon.js';

/**
 * Home feature registry: every feature Home can offer as a shortcut, in one
 * place: name (i18n key), short description, icon, where it opens (`to`, or
 * `categorySlug` for a main business category, resolved to its id when the
 * categories load) and which pages count as using it (`listing`, `detail`,
 * `businessDetail`) for the engagement ranking.
 *
 * The array order is the default ranking first-time visitors see; after that
 * each person's own use reorders it (see ENGAGEMENT and features/home/engagement).
 */
const BUSINESS_DETAIL = /^\/businesses\/(?!new$)[^/]+$/;

export const HOME_FEATURES = [
  { key: 'community', labelKey: 'tiles.community', icon: Users, to: '/community', listing: { path: '/community' }, detail: /^\/community\/(?!new$)[^/]+$/ },
  { key: 'news', labelKey: 'tiles.news', icon: Newspaper, to: '/news', listing: { path: '/news' }, detail: /^\/news\/[^/]+$/ },
  { key: 'events', labelKey: 'tiles.events', icon: CalendarDays, to: '/events', listing: { path: '/events' }, detail: /^\/events\/(?!submit$|submissions)[^/]+$/ },
  { key: 'announcements', labelKey: 'tiles.announcements', icon: Megaphone, to: '/news?type=announcement', listing: { path: '/news', params: { type: 'announcement' } } },
  { key: 'marketplace', labelKey: 'tiles.marketplace', icon: ShoppingBag, to: '/marketplace', listing: { path: '/marketplace' }, detail: /^\/marketplace\/listing\/[^/]+$/ },
  // Hostels & Rents: one shortcut; its screen offers Hostels or Houses & Rooms for Rent (never in the OLX feed).
  { key: 'hostelsRents', labelKey: 'tiles.hostelsRents', icon: BedDouble, to: '/hostels-rents', listing: { path: '/hostels-rents' } },
  // Food & Drinks: food places of the Tenali directory, by what they serve.
  { key: 'food', labelKey: 'tiles.food', icon: UtensilsCrossed, to: '/food', listing: { path: '/food' } },
  { key: 'lostFound', labelKey: 'tiles.lostFound', icon: SearchCheck, to: '/community?kind=lostfound', listing: { path: '/community', params: { kind: 'lostfound' } } },
  { key: 'campusGuide', labelKey: 'tiles.campusGuide', icon: MapPinned, to: '/campus', listing: { path: '/campus' } },
  { key: 'study', labelKey: 'tiles.study', icon: BookOpen, to: '/community?kind=study', listing: { path: '/community', params: { kind: 'study' } } },
  { key: 'opportunities', labelKey: 'tiles.opportunities', icon: Briefcase, to: '/news?type=opportunity', listing: { path: '/news', params: { type: 'opportunity' } } },
  { key: 'services', labelKey: 'tiles.services', icon: Wrench, to: '/businesses?kind=service', listing: { path: '/businesses', params: { kind: 'service' } }, businessDetail: true },
  { key: 'healthMedical', labelKey: 'tiles.health', icon: HeartPulse, categorySlug: 'health-medical', businessDetail: true },
  { key: 'offers', labelKey: 'tiles.offers', icon: Ticket, to: '/offers', listing: { path: '/offers' }, detail: /^\/offers\/[^/]+$/ },
  { key: 'educationCat', labelKey: 'tiles.education', icon: GraduationCap, categorySlug: 'education', businessDetail: true },
].map((f, i) => ({ ...f, descKey: `features.desc.${f.key}`, defaultRank: i, comingSoon: isComingSoon(f.key) }));

export const HOME_FEATURE_KEYS = new Set(HOME_FEATURES.map((f) => f.key));
export { BUSINESS_DETAIL };

/** Engagement scoring for the personalised shortcut order. All weights and timings live here. */
export const ENGAGEMENT = {
  /** Shortcuts shown on Home (the eighth grid cell is More); the rest are under More. */
  visibleCount: 7,
  weights: {
    open: 1, // opening a feature (its main list)
    action: 2, // opening an item in it
    return: 3, // first use of a feature in a new session, after using it before
  },
  /** Scores halve every this many days, so the order follows changing interests. */
  halfLifeDays: 14,
  /** The default order is a small head start, so one tap never reshuffles Home. */
  defaultHeadStart: 9, // spread over the shortcuts, so keep it above about half their count (15 now)
  /** Opening the same feature again within this time is not counted (double taps, back and forth). */
  repeatOpenMs: 30_000,
  /** A new session starts after this long without using the app. */
  sessionIdleMs: 30 * 60_000,
  /** The Home order is kept for the session; it is recalculated after this long at the latest. */
  reorderAfterMs: 30 * 60_000,
  maxScore: 1000,
};
