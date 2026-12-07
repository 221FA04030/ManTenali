import {
  BookOpen,
  Briefcase,
  CalendarDays,
  GraduationCap,
  HeartPulse,
  MapPinned,
  Megaphone,
  MessagesSquare,
  SearchCheck,
  ShoppingBag,
  Newspaper,
  TicketPercent,
} from 'lucide-react';
import { isComingSoon } from './comingSoon.js';

/** Discover list: every section of the app; later-phase ones dimmed "Coming soon". */
export const EXPLORE_ROWS = [
  { key: 'news', icon: Newspaper, to: '/news' },
  { key: 'announcements', icon: Megaphone, to: '/news?type=announcement' },
  { key: 'events', icon: CalendarDays, to: '/events' },
  { key: 'opportunities', icon: Briefcase, to: '/news?type=opportunity' },
  { key: 'campusGuide', icon: MapPinned, to: '/campus' },
  { key: 'community', icon: MessagesSquare, to: '/community' },
  { key: 'lostFound', icon: SearchCheck, to: '/community?kind=lostfound' },
  { key: 'study', icon: BookOpen, to: '/community?kind=study' },
  { key: 'marketplace', icon: ShoppingBag, to: '/marketplace' },
  { key: 'offers', icon: TicketPercent, to: '/offers' },
  { key: 'health', icon: HeartPulse, categorySlug: 'health-medical' },
  { key: 'education', icon: GraduationCap, categorySlug: 'education' },
].map((row) => ({
  ...row,
  titleKey: `explore.${row.key}.title`,
  subtitleKey: `explore.${row.key}.subtitle`,
  comingSoon: isComingSoon(row.key),
}));
