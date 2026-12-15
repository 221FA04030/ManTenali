import * as offersService from '../offers/offers.service.js';
import * as eventsService from '../events/events.service.js';
import * as newsService from '../news/news.service.js';
import * as communityService from '../community/community.service.js';

export const HOME_LIMITS = Object.freeze({ banner: 5, bannerNews: 3, offers: 4, events: 3, community: 3 });

/**
 * Banner (spec section 11): up to 5 items - pinned opportunities first (at most 3, so
 * events and offers still get a place), then next events and offers ending
 * soonest, alternating, until 5.
 */
export function composeBanner(pinned, events, offers, max = HOME_LIMITS.banner) {
  const items = pinned.slice(0, HOME_LIMITS.bannerNews).map((item) => ({ type: 'news', item }));
  const rest = [];
  for (let i = 0; i < Math.max(events.length, offers.length); i += 1) {
    if (events[i]) rest.push({ type: 'event', item: events[i] });
    if (offers[i]) rest.push({ type: 'offer', item: offers[i] });
  }
  // If there are too few events and offers, more pinned news fills the gap.
  const extraNews = pinned.slice(HOME_LIMITS.bannerNews).map((item) => ({ type: 'news', item }));
  return [...items, ...rest, ...extraNews].slice(0, max);
}

/**
 * GET /home: the Home screen in one request, composed from module services
 * (each applies its own public rules: published, valid, not expired).
 * The query (area / near me) is still accepted from older app versions but
 * no longer used: Home has no business lists.
 * `viewer` (optional) only marks which community posts they have liked.
 */
export async function getFeed(_query = {}, now = new Date(), viewer = null) {
  const [pinned, nextEvents, endingSoon, events, community] = await Promise.all([
    newsService.listPinned(HOME_LIMITS.banner, now), // pinned opportunities (the only news type still offered)
    eventsService.nextUpcoming(HOME_LIMITS.banner, now),
    offersService.listPublic({ page: 1, limit: HOME_LIMITS.banner, sort: 'endingSoon' }, now),
    eventsService.listPublic({ page: 1, limit: HOME_LIMITS.events, kind: 'event' }, now), // event cards only (ads have no dates or venue)
    communityService.latest(HOME_LIMITS.community, viewer),
  ]);
  return {
    banner: composeBanner(pinned, nextEvents, endingSoon.items),
    // Campus News and Notices were removed (December 2026): `today.notices` and `news` stay, always
    // empty, so app builds already installed on phones keep working.
    today: { notices: [], nextEvent: nextEvents[0] ?? null },
    offers: endingSoon.items.slice(0, HOME_LIMITS.offers),
    events: events.items,
    news: [],
    // The newest community posts. (The business directory and food lists left Home.)
    community,
  };
}
