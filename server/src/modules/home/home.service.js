import * as offersService from '../offers/offers.service.js';
import * as eventsService from '../events/events.service.js';
import * as newsService from '../news/news.service.js';
import * as communityService from '../community/community.service.js';

export const HOME_LIMITS = Object.freeze({ banner: 5, bannerNews: 3, notices: 4, offers: 4, events: 3, news: 3, community: 3 });

/**
 * Banner (spec section 11): up to 5 items - pinned news first (at most 3, so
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
  const [pinned, nextEvents, endingSoon, notices, events, news, community] = await Promise.all([
    newsService.listPinned(HOME_LIMITS.banner, now),
    eventsService.nextUpcoming(HOME_LIMITS.banner, now),
    offersService.listPublic({ page: 1, limit: HOME_LIMITS.banner, sort: 'endingSoon' }, now),
    newsService.latestNotices(HOME_LIMITS.notices, now),
    eventsService.listPublic({ page: 1, limit: HOME_LIMITS.events }, now),
    newsService.listPublic({ page: 1, limit: HOME_LIMITS.news, type: 'news' }, now),
    communityService.latest(HOME_LIMITS.community, viewer),
  ]);
  return {
    banner: composeBanner(pinned, nextEvents, endingSoon.items),
    today: { notices, nextEvent: nextEvents[0] ?? null },
    offers: endingSoon.items.slice(0, HOME_LIMITS.offers),
    events: events.items,
    news: news.items,
    // The newest community posts. (The business directory and food lists left Home.)
    community,
  };
}
