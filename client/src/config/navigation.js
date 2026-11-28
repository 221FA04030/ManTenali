import {
  BedDouble,
  Briefcase,
  Bus,
  CalendarDays,
  GraduationCap,
  HeartPulse,
  House,
  Landmark,
  MessagesSquare,
  Newspaper,
  Store,
  TicketPercent,
  UtensilsCrossed,
  Settings,
  Ticket,
  Users,
} from 'lucide-react';
import { isComingSoon } from './comingSoon.js';

/**
 * Home shortcuts, in the order of the home design (DOCS/refrence.jpeg). Each
 * one opens real data: a page (`to`) or a main business category
 * (`categorySlug`, resolved to its id when categories load).
 */
export const HOME_TILES = [
  { key: 'food', labelKey: 'tiles.food', icon: UtensilsCrossed, to: '/food' },
  // Local Businesses: the former Shopping category (same category and businesses).
  { key: 'shopping', labelKey: 'tiles.localBusinesses', icon: Store, categorySlug: 'shopping' },
  { key: 'healthMedical', labelKey: 'tiles.health', icon: HeartPulse, categorySlug: 'health-medical' },
  { key: 'educationCat', labelKey: 'tiles.education', icon: GraduationCap, categorySlug: 'education' },
  { key: 'services', labelKey: 'tiles.services', icon: Settings, to: '/businesses?kind=service' },
  { key: 'hotels', labelKey: 'tiles.hotels', icon: BedDouble, categorySlug: 'hotels-stay' },
  { key: 'offers', labelKey: 'tiles.offers', icon: Ticket, to: '/offers' },
  { key: 'events', labelKey: 'tiles.events', icon: CalendarDays, to: '/events' },
  { key: 'news', labelKey: 'tiles.news', icon: Newspaper, to: '/news' },
  { key: 'community', labelKey: 'tiles.community', icon: Users, to: '/community' },
].map((tile) => ({ ...tile, comingSoon: isComingSoon(tile.key) }));

/** Discover list: every section of the app; later-phase ones dimmed "Coming soon". */
export const EXPLORE_ROWS = [
  { key: 'shops', icon: Store, to: '/businesses' },
  { key: 'food', icon: UtensilsCrossed, to: '/food' },
  { key: 'offers', icon: TicketPercent, to: '/offers' },
  { key: 'news', icon: Newspaper, to: '/news' },
  { key: 'events', icon: CalendarDays, to: '/events' },
  { key: 'community', icon: MessagesSquare, to: '/community' },
  { key: 'health', icon: HeartPulse, categorySlug: 'health-medical' },
  { key: 'education', icon: GraduationCap, categorySlug: 'education' },
  { key: 'transport', icon: Bus },
  { key: 'publicServices', icon: Landmark },
  { key: 'realEstate', icon: House },
  { key: 'jobs', icon: Briefcase },
].map((row) => ({
  ...row,
  titleKey: `explore.${row.key}.title`,
  subtitleKey: `explore.${row.key}.subtitle`,
  comingSoon: isComingSoon(row.key),
}));
