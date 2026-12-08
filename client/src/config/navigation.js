import { Briefcase, CalendarDays, GraduationCap, MapPinned, MessagesSquare, ShoppingBag, TicketPercent } from 'lucide-react';
import { isComingSoon } from './comingSoon.js';

/** Discover list: every section of the app; later-phase ones dimmed "Coming soon". */
export const EXPLORE_ROWS = [
  { key: 'events', icon: CalendarDays, to: '/events' },
  { key: 'opportunities', icon: Briefcase, to: '/news?type=opportunity' },
  { key: 'campusGuide', icon: MapPinned, to: '/campus' },
  { key: 'community', icon: MessagesSquare, to: '/community' },
  { key: 'marketplace', icon: ShoppingBag, to: '/marketplace' },
  { key: 'offers', icon: TicketPercent, to: '/offers' },
  { key: 'education', icon: GraduationCap, categorySlug: 'education' },
].map((row) => ({
  ...row,
  titleKey: `explore.${row.key}.title`,
  subtitleKey: `explore.${row.key}.subtitle`,
  comingSoon: isComingSoon(row.key),
}));
