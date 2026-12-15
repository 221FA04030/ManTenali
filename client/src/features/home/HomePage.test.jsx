import { describe, it, expect } from 'vitest';
import { screen, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderApp } from '../../test/render.jsx';
import { mockApi, ok } from '../../test/mockApi.js';
import i18n from '../../app/i18n.js';

describe('Home screen and app shell', () => {
  it('renders header, search and tiles; later-phase tiles are not tappable', async () => {
    renderApp('/');
    expect(await screen.findByRole('heading', { level: 1, name: 'ManaVignan' })).toBeInTheDocument();
    // No area selector under the name (Near me / All areas removed, Dec 2026); the search bar.
    expect(screen.queryByRole('combobox', { name: 'Choose your area' })).toBeNull();
    expect(screen.queryByRole('option', { name: 'Near me' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Search ManaVignan' })).toHaveTextContent('Search events, ads, places...');
    // The updates bell only opened Campus News and Notices, which were removed.
    expect(screen.queryByRole('button', { name: 'Today at Vignan updates' })).toBeNull();
    expect(screen.getByRole('link', { name: /Ravi Kumar/ })).toHaveAttribute('href', '/profile'); // signed in: the account button

    // Seven shortcuts in the default order (first visit), and More as the eighth cell.
    const grid = screen.getByRole('region', { name: 'Browse categories' });
    const tiles = within(grid).getAllByRole('link');
    // Campus Transport (live college buses) first, then Rentals (Bikes and Cars) and OLX; Bikes and
    // Cars are never shortcuts of their own. The eighth feature, Academics, starts under More.
    expect(tiles.map((a) => a.textContent)).toEqual(['Campus Transport', 'Rentals', 'OLX', 'Events & Ads', 'Hostels & Rentals', 'Food & Drinks', 'Campus services']);
    expect(within(grid).getByRole('link', { name: 'Campus Transport' })).toHaveAttribute('href', '/transport');
    expect(within(grid).queryByRole('link', { name: /^(Bikes|Cars|Bike Rentals|Car Rentals)$/ })).toBeNull();
    expect(within(grid).getAllByRole('listitem')).toHaveLength(8);
    // Community is a bottom-navigation tab; Campus Guide and Careers were removed (Dec 2026).
    expect(within(grid).queryByRole('link', { name: /^Community$|Campus guide|Careers/ })).toBeNull();
    expect(grid.querySelector('a[href^="/campus"], a[href^="/news"], a[href="/community"]')).toBeNull();
    // Removed features: Campus News, Notices, Lost & Found, Study Corner and Health.
    expect(within(grid).queryByRole('link', { name: /Campus news|Notices|Lost & found|Study corner|^Health/ })).toBeNull();
    // The Business feature was removed; the old Food & Dining came back as Food & Drinks.
    expect(within(grid).queryByRole('link', { name: 'Food & Dining' })).toBeNull();
    expect(within(grid).queryByRole('link', { name: 'Businesses' })).toBeNull();
    // Hostels & Rentals: one shortcut, to the screen where people choose hostels or rentals.
    expect(within(grid).getByRole('link', { name: 'Hostels & Rentals' })).toHaveAttribute('href', '/hostels-rents');
    expect(within(grid).getByRole('link', { name: 'Food & Drinks' })).toHaveAttribute('href', '/food');
    expect(within(grid).getByRole('link', { name: 'Campus services' })).toHaveAttribute('href', '/businesses?kind=service');
    // Rentals (bikes and cars) replaced Student offers (still in the menu and Discover).
    expect(within(grid).getByRole('link', { name: 'Rentals' })).toHaveAttribute('href', '/vehicle-rentals');
    expect(within(grid).getByRole('link', { name: 'OLX' })).toHaveAttribute('href', '/marketplace');
    expect(within(grid).queryByRole('link', { name: 'Marketplace' })).toBeNull(); // renamed OLX
    expect(within(grid).queryByRole('link', { name: 'Student offers' })).toBeNull();
    expect(screen.queryByRole('region', { name: 'Explore ManaVignan' })).toBeNull();

    // More lists the one feature that is not on the grid.
    await userEvent.setup().click(within(grid).getByRole('button', { name: /More features/ }));
    const more = await screen.findByRole('dialog', { name: 'All features' });
    expect(within(more).getAllByRole('link').map((a) => a.textContent)).toEqual([expect.stringMatching(/^Academics/)]);
  });

  it('category shortcuts open their real category; a category that does not exist stays "Coming soon"', async () => {
    mockApi({
      'GET /categories': () =>
        ok([
          { id: 'c-shop', slug: 'shopping', parentId: null, name: { en: 'Shopping', te: null } },
          { id: 'c-health', slug: 'health-medical', parentId: null, name: { en: 'Health & Medical', te: null } },
          { id: 'c-edu', slug: 'education', parentId: null, name: { en: 'Education', te: null } },
        ]),
    });
    renderApp('/');
    const grid = await screen.findByRole('region', { name: 'Browse categories' });
    // Academics starts under More (the grid shows seven features).
    await userEvent.setup().click(within(grid).getByRole('button', { name: /More features/ }));
    const more = await screen.findByRole('dialog', { name: 'All features' });
    await waitFor(() => expect(within(more).getByRole('link', { name: /Academics/ })).toHaveAttribute('href', '/businesses?categoryId=c-edu'));
    expect(within(grid).queryAllByText('Soon')).toHaveLength(0);
    expect(within(grid).queryByRole('link', { name: /^Health/ })).toBeNull(); // Health was removed
    expect(within(grid).queryByText(/Local Businesses|Shopping/)).toBeNull(); // feature removed
    expect(within(grid).queryByText('Hotels & Stay')).toBeNull(); // town feature removed
  });

  it('signed-in people see their profile button; Home shows the community ticker under the shortcuts and no business or food sections', async () => {
    const biz = (id, name) => ({
      id, slug: id, name, kind: 'food', category: null, subcategory: null, area: 'Hostels', location: null, photo: null,
      isVerified: true, isSeed: false, ratingAvg: 4.5, ratingCount: 3, isOpenNow: null, contact: {}, updatedAt: '2026-11-25T04:00:00.000Z',
    });
    const post = {
      id: 'p1', kind: 'question', text: 'Where is a good tailor?', photo: null, area: null, business: null,
      author: { id: 'u9', name: 'Lakshmi', avatarUrl: null }, likeCount: 0, commentCount: 0, likedByMe: false, isMine: false,
      isSeed: false, createdAt: '2026-11-25T04:00:00.000Z', editedAt: null,
    };
    const { calls } = mockApi({
      'GET /auth/me': () => ok({ id: 'u1', name: 'Ravi Kumar', email: 'r@example.com', role: 'user', avatarUrl: null, language: 'en', status: 'active' }),
      'GET /home': () =>
        ok({
          banner: [], today: { notices: [], nextEvent: null }, nearby: { mode: 'all', items: [] }, offers: [LIVE_OFFER], events: [], news: [],
          food: [biz('b1', 'Padma Meals')],
          featured: [biz('b2', 'Sri Hardware')],
          community: [post],
        }),
    });
    renderApp('/');
    expect(await screen.findByRole('link', { name: 'Your profile (Ravi Kumar)' })).toHaveAttribute('href', '/profile');
    await waitFor(() => expect(calls.some((c) => c.path === '/home')).toBe(true));
    await feedShown();
    // The API still sends these lists; Home no longer shows them (Business and Food features removed;
    // the community feed moved off Home in Dec 2026: Community is a bottom-navigation tab).
    expect(screen.queryByRole('region', { name: /Popular restaurants/ })).toBeNull();
    expect(screen.queryByRole('region', { name: /Verified businesses/ })).toBeNull();
    expect(screen.queryByText('Padma Meals')).toBeNull();
    // Community posts: a right-to-left ticker of compact cards; tapping one opens the post.
    const community = await screen.findByRole('region', { name: /From the community/ });
    const cards = within(community).getByRole('list', { name: /From the community/ });
    const card = within(cards).getByRole('link', { name: /Lakshmi.*Where is a good tailor\?/ });
    expect(card).toHaveAttribute('href', '/community/p1');
    expect(within(community).getByRole('link', { name: /See all/ })).toHaveAttribute('href', '/community');
    // Once for people and screen readers: the ticker's repeated cards are hidden and not focusable.
    expect(screen.getAllByRole('link', { name: /Where is a good tailor\?/ })).toHaveLength(1);
    const repeats = screen.getAllByText('Where is a good tailor?').map((el) => el.closest('li'));
    expect(repeats.slice(1).every((li) => li.getAttribute('aria-hidden') === 'true' && li.querySelector('a').tabIndex === -1)).toBe(true);
    expect(screen.queryByRole('region', { name: /News & Updates/ })).toBeNull(); // Campus News and Notices were removed
    // One product feed only: no Local OLX category row, no Recently Listed or Recently viewed section.
    expect(screen.queryByRole('region', { name: /Local OLX|^Recently Listed|Recently viewed/ })).toBeNull();
    expect(screen.getAllByRole('region', { name: /^OLX – Recently Added/ })).toHaveLength(1);
    const services = screen.getByRole('region', { name: /Home Repairs & Services/ });
    expect(within(within(services).getByRole('list')).getAllByRole('link').map((l) => [l.textContent, l.getAttribute('href')])).toEqual([
      ['AC Repair & Service', '/businesses?kind=service&type=ac'],
      ['RO Water Purifier Service', '/businesses?kind=service&type=ro'],
      ['Refrigerator Repair', '/businesses?kind=service&type=fridge'],
      ['Electricians', '/businesses?kind=service&type=electrician'],
      ['Plumbers', '/businesses?kind=service&type=plumbing'],
      ['Carpenters', '/businesses?kind=service&type=carpenter'],
      ['Painters', '/businesses?kind=service&type=painter'],
      ['Washing Machine Repair', '/businesses?kind=service&type=washing'],
    ]);
    expect(within(services).getByRole('link', { name: /See all/ })).toHaveAttribute('href', '/businesses?kind=service');
    // Order: shortcuts, Community, Hostels & Rentals, the OLX feed, Food & Drinks, Home Repairs & Services.
    const order = ['Browse categories', /From the community/, /^Hostels & Rentals/, /^OLX – Recently Added/, /^Food & Drinks/, /Home Repairs & Services/].map((name) => screen.getByRole('region', { name }));
    for (let i = 1; i < order.length; i += 1) {
      expect(order[i - 1].compareDocumentPosition(order[i]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
    expect(screen.queryByRole('region', { name: /Active offers/ })).toBeNull(); // empty sections are hidden
  });

  it('the Campus services card is gone; there is no area selector', async () => {
    renderApp('/');
    expect(await screen.findByRole('region', { name: /Food & Drinks/ })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Campus services' })).toBeNull();
    expect(screen.queryByText(/Campus services keep student life running/)).toBeNull();
    // No speech recognition in this browser: no microphone button.
    expect(screen.queryByRole('button', { name: 'Search by voice' })).toBeNull();
    expect(screen.queryByRole('combobox', { name: 'Choose your area' })).toBeNull();
  });

  it('the search button opens the search page', async () => {
    const { router } = renderApp('/');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Search ManaVignan' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/search'));
  });

  it('bottom navigation marks the active tab and navigates', async () => {
    const { router } = renderApp('/');
    const user = userEvent.setup();
    const nav = await screen.findByRole('navigation', { name: 'Main navigation' });
    expect(within(nav).getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page');
    await user.click(within(nav).getByRole('link', { name: 'Discover' }));
    expect(router.state.location.pathname).toBe('/discover');
    await waitFor(() =>
      expect(within(nav).getByRole('link', { name: 'Discover' })).toHaveAttribute('aria-current', 'page'),
    );
    for (const label of ['Post', 'Community', 'Profile']) {
      expect(within(nav).getByRole('link', { name: label })).toBeInTheDocument();
    }
    // Community replaced Saved (Saved stays in the menu and on Profile).
    expect(within(nav).queryByRole('link', { name: 'Saved' })).toBeNull();
    expect(within(nav).getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual(['/', '/discover', '/suggest', '/community', '/profile']);
    await user.click(within(nav).getByRole('link', { name: 'Community' }));
    expect(router.state.location.pathname).toBe('/community');
    await waitFor(() => expect(within(nav).getByRole('link', { name: 'Community' })).toHaveAttribute('aria-current', 'page'));
  });

  it('switches the UI to Telugu from the menu and remembers it', async () => {
    renderApp('/');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Open menu' }));
    await user.click(screen.getByRole('button', { name: 'తెలుగు' }));
    expect(await screen.findAllByText('మనవిజ్ఞాన్')).not.toHaveLength(0);
    expect(screen.getAllByRole('link', { name: 'కార్యక్రమాలు & ప్రకటనలు' }).length).toBeGreaterThan(0);
    expect(document.documentElement.lang).toBe('te');
    expect(JSON.parse(window.localStorage.getItem('mt.lang'))).toBe('te');
  });

  it('the menu drawer: profile, real sections, the current page marked, and it closes on Escape, outside tap or navigation', async () => {
    const { router } = renderApp('/');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Open menu' }));
    const drawer = await screen.findByRole('dialog', { name: 'Menu' });
    expect(document.body.style.overflow).toBe('hidden');
    expect(within(drawer).getByRole('link', { name: /Edit profile/ })).toHaveAttribute('href', '/profile');
    const links = Object.fromEntries(within(drawer).getAllByRole('link').map((a) => [a.textContent.trim(), a.getAttribute('href')]));
    expect(links).toMatchObject({
      Home: '/',
      OLX: '/marketplace',
      Community: '/community',
      Services: '/businesses?kind=service',
      Offers: '/offers',
      'Events & Ads': '/events',
      Saved: '/saved',
      'My ads': '/marketplace/my-listings',
      'My businesses & services': '/manage',
      'Help & support': '/suggest',
      'About ManaVignan': '/about',
    });
    expect(Object.values(links)).not.toContain('/news?type=opportunity'); // Careers was removed
    // only the page we are on is marked
    expect(within(drawer).getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page');
    expect(within(drawer).getAllByRole('link').filter((a) => a.getAttribute('aria-current') === 'page')).toHaveLength(1);
    // no admin entry for a regular user, and no duplicate entries
    expect(within(drawer).queryByRole('link', { name: 'Admin' })).toBeNull();
    expect(new Set(Object.keys(links)).size).toBe(within(drawer).getAllByRole('link').length);
    expect(Object.keys(links)).not.toEqual(expect.arrayContaining(['News'])); // removed features are not in the menu
    expect(Object.keys(links).filter((k) => /^(News|Health)$/.test(k))).toEqual([]);

    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Menu' })).toBeNull());
    expect(document.body.style.overflow).toBe('');

    await user.click(screen.getByRole('button', { name: 'Open menu' }));
    await user.click(within(await screen.findByRole('dialog', { name: 'Menu' })).getByRole('link', { name: 'Community' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/community'));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Menu' })).toBeNull());
  });

  it('shows a not-found page for unknown routes', async () => {
    renderApp('/nope');
    expect(await screen.findAllByText('Page not found')).not.toHaveLength(0);
  });
});

const newsItem = (o = {}) => ({
  id: 'n1', slug: 'internship-drive', title: 'Summer internship drive', summary: 'Local firms are hiring interns for 8 weeks.', type: 'opportunity', category: null,
  coverImage: null, sourceName: 'Placement cell', sourceUrl: null, publishedAt: '2026-11-25T04:00:00.000Z', updatedAt: '2026-11-25T04:00:00.000Z',
  validUntil: null, validUntilLocal: null, isPinned: true, isExpired: false, isSeed: false, ...o,
});
const eventItem = (o = {}) => ({
  id: 'e1', slug: 'food-festival', title: 'Andhra Food Festival', description: '', category: null, startAt: '2026-11-29T11:30:00.000Z', endAt: '2026-11-29T16:30:00.000Z',
  startLocal: '2026-11-29T17:00', endLocal: '2026-11-29T22:00', allDay: false, venue: { name: 'School Grounds', address: 'On campus', area: 'On campus' }, location: null,
  bannerImage: null, bookingUrl: null, priceInfo: null, organizerName: 'Club', business: null, isCancelled: false, cancelReason: null, isSeed: false, ...o,
});
const offerItem = (o = {}) => ({
  id: 'o1', businessId: 'b1', business: { id: 'b1', name: 'Padma Meals', slug: 'padma-meals', area: 'Vadlamudi' }, title: 'Free sweet with family meals', description: '',
  discountLabel: 'Free sweet', couponCode: null, terms: 'x', redemptionInstructions: '', image: null, validFrom: '2026-11-20T00:00:00.000Z', validTo: '2026-11-27T18:29:59.999Z',
  validFromDate: '2026-11-20', validToDate: '2026-11-27', isSeed: false, canManage: false, ...o,
});
/** A live offer (the top banner shows it): on screen once GET /home has answered. */
const LIVE_OFFER = offerItem({ id: 'o-live', title: 'Feed loaded offer', validTo: '2099-12-31T18:29:59.999Z', validToDate: '2099-12-31' });
const feedShown = async () => expect((await screen.findAllByText('Feed loaded offer')).length).toBeGreaterThan(0);
const businessItem = (o = {}) => ({
  id: 'b1', slug: 'padma-meals', name: 'Padma Meals', kind: 'food', category: null, subcategory: null, area: 'Hostels', addressLine: 'x', location: null,
  photo: null, isVerified: false, isSeed: true, ratingAvg: 0, ratingCount: 0, isOpenNow: true, contact: { phone: null, whatsapp: null }, priceRange: null, food: null,
  updatedAt: '2026-11-25T04:00:00.000Z', ...o,
});
const feed = (o = {}) => ({
  banner: [
    { type: 'news', item: newsItem() },
    { type: 'event', item: eventItem() },
    { type: 'offer', item: offerItem() },
  ],
  today: { notices: [], nextEvent: eventItem() },
  nearby: { mode: 'area', area: 'Hostels', items: [businessItem({ contact: { phone: '+91 90000 00001', whatsapp: '9000000001' }, location: { lat: 16.24, lng: 80.64 } })] },
  offers: [offerItem()],
  events: [eventItem()],
  news: [],
  ...o,
});
const FOOD = [
  ['Biryani', '/food/biryani'],
  ['Juices', '/food/juices'],
  ['Tea', '/food/tea'],
  ['Bakery', '/food/bakery'],
  ['Tiffins', '/food/tiffins'],
  ['Ice Creams & Desserts', '/food/ice-creams-desserts'],
  ['Fast Foods', '/food/fast-foods'],
];
/** Event and highlight sections removed from Home in December 2026. */
const GONE = /Happening at Vignan|Highlights at Vignan|What's Happening|Explore ManaVignan|Campus services/;

describe('Home feed (GET /home)', () => {
  it('has no event cards, banners or highlights carousel, and no Campus news or notices section, even when the feed has events', async () => {
    window.localStorage.setItem('mt.area', JSON.stringify('Hostels'));
    const { calls } = mockApi({ 'GET /home': () => ok(feed({ offers: [LIVE_OFFER] })) });
    renderApp('/');
    await feedShown();
    // Happening at Vignan, the highlights carousel and What's Happening were removed.
    const regions = screen.getAllByRole('region').map((r) => r.getAttribute('aria-label') ?? r.textContent.slice(0, 40));
    expect(regions.filter((r) => GONE.test(r))).toEqual([]);
    expect(screen.queryByText('Andhra Food Festival')).toBeNull(); // the feed's event is not shown as a card or banner
    expect(screen.queryByText('Summer internship drive')).toBeNull(); // the old highlight
    expect(document.querySelector('main a[href^="/events/"]')).toBeNull();
    // The only dots left are the top banner's (offer + campus photographs).
    const dots = screen.getAllByRole('button', { name: /^Show highlight \d of \d$/ });
    expect(dots.every((b) => b.closest('[aria-label="Offers and campus"]'))).toBe(true);

    // Campus News and Notices were removed: no "News & Updates" section and no links to the news list.
    expect(screen.queryByRole('region', { name: /News & Updates/ })).toBeNull();
    expect(document.querySelector('main a[href="/news"]')).toBeNull();
    expect(document.querySelector('main a[href*="type=announcement"]')).toBeNull();
    expect(document.querySelector('main a[href*="kind=lostfound"], main a[href*="kind=study"]')).toBeNull();

    // No nearby-businesses section (Business feature removed), even when the API sends one.
    expect(screen.queryByRole('region', { name: /Businesses in Hostels/ })).toBeNull();
    // No ManaVignan sign-off at the bottom of Home.
    expect(screen.queryByText('Made in Tenali, for Tenali')).toBeNull();
    expect(document.querySelector('main')?.textContent ?? '').not.toMatch(/MANA\s*TENALI/);
    expect(screen.queryByRole('region', { name: /Active offers|Upcoming events|Latest news/ })).toBeNull();
    // An area saved before the choosers were removed no longer filters Home.
    expect(calls.find((c) => c.path === '/home').query).toEqual({});
  });

  it('Food & Drinks: exactly seven photo categories (Ice Creams & Desserts is one), each opening its list', async () => {
    const { router } = renderApp('/');
    const food = await screen.findByRole('region', { name: /^Food & Drinks/ });
    const list = within(food).getByRole('list', { name: 'Food & Drinks' });
    const cards = within(list).getAllByRole('link');
    expect(cards.map((a) => [a.textContent, a.getAttribute('href')])).toEqual(FOOD);
    expect(within(list).queryByText(/^Ice Creams?$|^Desserts$/)).toBeNull(); // combined, never separate
    // A real photo in every card, all different, in the same rounded square frame.
    const imgs = cards.map((a) => a.querySelector('img'));
    expect(imgs.every(Boolean)).toBe(true);
    expect(new Set(imgs.map((i) => i.getAttribute('src'))).size).toBe(7);
    expect(imgs.every((i) => i.getAttribute('src').endsWith('.webp'))).toBe(true);
    expect(cards.every((a) => a.querySelector('.aspect-square.rounded-xl'))).toBe(true);
    expect(list).toHaveClass('overflow-x-auto');
    expect(within(food).getByRole('link', { name: /See all/ })).toHaveAttribute('href', '/food');
    // Same look as Home Repairs & Services.
    const services = within(screen.getByRole('region', { name: /Home Repairs & Services/ })).getByRole('list');
    expect(list.className).toBe(services.className);
    await userEvent.setup().click(within(list).getByRole('link', { name: 'Ice Creams & Desserts' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/food/ice-creams-desserts'));
  });

  it('hides the banner and empty sections, leaving no gap', async () => {
    mockApi({ 'GET /home': () => ok(feed({ banner: [], today: { notices: [], nextEvent: null }, nearby: { mode: 'all', items: [] }, offers: [], events: [], news: [] })) });
    renderApp('/');
    expect(await screen.findByRole('region', { name: /^Food & Drinks/ })).toBeInTheDocument();
    expect(screen.queryByText('No updates right now. Check back later.')).toBeNull();
    // No empty section boxes left behind.
    expect([...document.querySelectorAll('main section')].filter((sec) => !sec.textContent.trim())).toHaveLength(0);
    expect(screen.getByRole('region', { name: 'Browse categories' })).toBeInTheDocument();
  });

  it('shows community posts as a looping, swipeable ticker without buttons, or a simple empty state', async () => {
    const post = (id, text, photo = null) => ({
      id, kind: 'update', text, photo, area: null, business: null, author: { id: `u-${id}`, name: `Author ${id}`, avatarUrl: null },
      likeCount: 2, commentCount: 1, likedByMe: false, isMine: false, isSeed: false, createdAt: '2026-11-25T04:00:00.000Z', editedAt: null,
    });
    mockApi({ 'GET /home': () => ok(feed({ community: [post('p1', 'Power back in Hostels'), post('p2', 'Lost dog near the bus stand', { url: 'https://res.cloudinary.com/demo/image/upload/dog.jpg' })] })) });
    const { unmount } = renderApp('/');
    const community = await screen.findByRole('region', { name: /From the community/ });
    const row = within(community).getByRole('list', { name: /From the community/ });
    expect(row).toHaveClass('overflow-x-auto');
    const links = within(row).getAllByRole('link').filter((a) => !a.getAttribute('href').includes('#'));
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['/community/p1', '/community/p2']);
    expect(links[0].querySelector('img')).toBeNull();
    expect(links[1].querySelector('img')).toHaveClass('aspect-video'); // a small 16:9 thumbnail
    // A continuous ticker (hover or touch pauses it): no pause, play, previous or next buttons.
    expect(within(community).queryByRole('button', { name: /Pause|Play|More posts|Previous posts/ })).toBeNull();
    expect(within(row).getAllByRole('button', { name: /Like/ })).toHaveLength(2);
    const all = row.querySelectorAll('li');
    expect(all.length).toBeGreaterThanOrEqual(4);
    expect([...all].slice(2).every((li) => li.getAttribute('aria-hidden') === 'true')).toBe(true);
    expect(row).not.toHaveClass('snap-x');
    unmount();

    mockApi({ 'GET /home': () => ok(feed({ community: [] })) });
    renderApp('/');
    // The last feed (with posts) shows first from this device; the fresh one replaces it.
    const empty = await screen.findByRole('region', { name: /From the community/ });
    expect(await within(empty).findByText(/No community posts yet/)).toBeInTheDocument();
    expect(within(empty).queryByRole('list')).toBeNull();
  });

  it('a repeat visit shows the last feed at once, then the fresh one; nothing is shown from another place', async () => {
    const offer = (title) => offerItem({ id: 'o-live', title, validTo: '2099-12-31T18:29:59.999Z', validToDate: '2099-12-31' });
    let text = 'Old campus offer';
    const { calls } = mockApi({ 'GET /home': () => ok(feed({ offers: [offer(text)] })) });
    const first = renderApp('/');
    expect((await screen.findAllByText(/Old campus offer/)).length).toBeGreaterThan(0);
    first.unmount();

    // Next visit: the saved copy is on screen before the request returns.
    let release;
    text = 'New campus offer';
    mockApi({
      'GET /home': () => new Promise((resolve) => { release = () => resolve(ok(feed({ offers: [offer(text)] }))); }),
    });
    renderApp('/');
    expect((await screen.findAllByText(/Old campus offer/)).length).toBeGreaterThan(0);
    expect(screen.queryByText('Loading...')).toBeNull();
    await waitFor(() => expect(release).toBeTypeOf('function'));
    release();
    expect((await screen.findAllByText(/New campus offer/)).length).toBeGreaterThan(0);
    expect(calls.length).toBeGreaterThan(0);
  });

  it('says so when the server is slow, without blocking the shortcuts', async () => {
    mockApi({ 'GET /home': () => new Promise(() => {}) }); // never answers
    renderApp('/');
    expect(await screen.findByRole('region', { name: 'Browse categories' })).toBeInTheDocument();
    expect(await screen.findByText(/taking longer than usual/, {}, { timeout: 7000 })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Rentals' })).toHaveAttribute('href', '/vehicle-rentals');
  }, 12000);

  it('keeps tiles and search working when the feed fails, with a retry', async () => {
    let fail = true;
    mockApi({ 'GET /home': () => (fail ? { status: 500, body: { success: false, error: { code: 'INTERNAL_ERROR', message: 'x' } } } : ok(feed({ offers: [LIVE_OFFER] }))) });
    renderApp('/');
    const retry = await screen.findByRole('button', { name: 'Try again' });
    expect(screen.getByRole('button', { name: 'Search ManaVignan' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Browse categories' })).toBeInTheDocument();
    fail = false;
    await userEvent.setup().click(retry);
    await feedShown();
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });

  it('has Telugu labels', async () => {
    mockApi({ 'GET /home': () => ok(feed()) });
    await i18n.changeLanguage('te');
    renderApp('/');
    expect(await screen.findByRole('region', { name: 'విభాగాలను చూడండి' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: /వార్తలు & అప్‌డేట్స్/ })).toBeNull();
  });
});

describe('Happening at Vignan was removed', () => {
  it('upcoming events never show as cards, banners or a carousel on Home; Events stays one tap away', async () => {
    const future = eventItem({
      id: 'e9', slug: 'kite-festival', title: 'Sankranti Kite Festival', startAt: '2030-01-14T03:30:00.000Z', endAt: '2030-01-14T12:30:00.000Z',
      startLocal: '2030-01-14T09:00', endLocal: '2030-01-14T18:00',
    });
    mockApi({ 'GET /home': () => ok(feed({ events: [future], banner: [{ type: 'event', item: future }], offers: [LIVE_OFFER] })) });
    renderApp('/');
    await feedShown();
    expect(screen.queryByText('Sankranti Kite Festival')).toBeNull();
    expect(screen.queryByRole('region', { name: GONE })).toBeNull();
    expect(document.querySelectorAll('[aria-roledescription="carousel"]')).toHaveLength(1); // only the top offers banner
    expect(within(screen.getByRole('region', { name: 'Browse categories' })).getByRole('link', { name: 'Events & Ads' })).toHaveAttribute('href', '/events');
  });
});

describe('Home top banner', () => {
  const TOP = 'Offers and campus';
  const slideTitles = (region) => within(region).getAllByRole('group', { hidden: false }).length;
  const realSlides = (region) => [...region.querySelectorAll('[aria-roledescription="slide"]')];

  it('shows only real campus photos when there are no offers (A-Block and H-Block first); never a placeholder', async () => {
    mockApi({ 'GET /home': () => ok(feed({ offers: [] })) });
    renderApp('/');
    expect(await screen.findByText(/Good (morning|afternoon|evening), Ravi/)).toBeInTheDocument();
    const top = await screen.findByRole('region', { name: TOP });
    const slides = realSlides(top);
    expect(slides.map((li) => li.querySelector('.font-display').textContent)).toEqual(['A-Block', 'H-Block', 'Vignan campus', 'Innovation at Vignan', 'Sports grounds']);
    // Pictures only: they opened Campus Guide and Careers, both removed.
    expect(slides.every((li) => !li.querySelector('a'))).toBe(true);
    const img = (i) => slides[i].querySelector('img');
    expect(img(0).getAttribute('src')).toBe('/assets/manavignan/campus/vignan-a-block-750.webp'); // never upscaled
    expect(img(0).getAttribute('srcset')).toBe('/assets/manavignan/campus/vignan-a-block-480.webp 480w, /assets/manavignan/campus/vignan-a-block-750.webp 750w');
    expect(img(0)).toHaveAttribute('loading', 'eager');
    expect(img(1).getAttribute('src')).toBe('/assets/manavignan/campus/vignan-h-block-960.webp');
    expect(img(4).getAttribute('srcset')).toContain('vignan-sports-track-1280.webp 1280w');
    // The owner's photographs carry no made-up credit; Commons photographs keep theirs.
    expect(slides[0]).not.toHaveTextContent('Photo:');
    expect(slides[2]).toHaveTextContent('Photo: Vin09, CC BY-SA 4.0');
    expect(slides.every((li) => li.querySelector('img').getAttribute('src').endsWith('.webp'))).toBe(true);
    expect(top).not.toHaveTextContent(/Photo coming soon|NTR Library/); // no library photograph yet: skipped
    expect(within(top).getAllByRole('button', { name: /^Show highlight \d of 5$/ })).toHaveLength(5);
    expect(slideTitles(top)).toBe(1); // one dot group
  });

  it('leads with live offers (title, deal, business, validity, action), then the campus; expired offers never show', async () => {
    const live = offerItem({ id: 'o7', title: 'Student meal combo', discountLabel: '20% off', validTo: '2099-01-01T18:29:59.999Z', validToDate: '2099-01-01' });
    const expired = offerItem({ id: 'o8', title: 'Old deal', validTo: '2020-01-01T18:29:59.999Z', validToDate: '2020-01-01' });
    mockApi({ 'GET /home': () => ok(feed({ offers: [live, expired] })) });
    renderApp('/');
    const top = await screen.findByRole('region', { name: TOP });
    await waitFor(() => expect(realSlides(top)).toHaveLength(6));
    const first = realSlides(top)[0];
    expect(first).toHaveTextContent(/Offer · 20% off.*Student meal combo.*Padma Meals · Valid till 1 Jan 2099.*View offer/);
    expect(within(first).getByRole('link')).toHaveAttribute('href', '/offers/o7');
    expect(within(top).queryByText('Old deal')).toBeNull();
  });

  it('moves on by itself, and by the arrows and dots; it can be paused', async () => {
    mockApi({ 'GET /home': () => ok(feed({ offers: [] })) });
    renderApp('/');
    const top = await screen.findByRole('region', { name: TOP });
    const user = userEvent.setup();
    const dot = (n) => within(top).getByRole('button', { name: `Show highlight ${n} of 5` });
    expect(dot(1)).toHaveAttribute('aria-current', 'true');
    await user.click(within(top).getByRole('button', { name: 'Next slide' }));
    expect(dot(2)).toHaveAttribute('aria-current', 'true');
    await user.click(dot(5));
    expect(dot(5)).toHaveAttribute('aria-current', 'true');
    await user.click(within(top).getByRole('button', { name: 'Next slide' })); // loops round
    expect(dot(1)).toHaveAttribute('aria-current', 'true');
    await user.click(dot(4));
    await user.click(within(top).getByRole('button', { name: 'Previous slide' }));
    expect(dot(3)).toHaveAttribute('aria-current', 'true');
    await user.click(within(top).getByRole('button', { name: 'Pause highlights' }));
    expect(within(top).getByRole('button', { name: 'Play highlights' })).toBeInTheDocument();
    await user.click(within(top).getByRole('button', { name: 'Play highlights' }));
    await user.unhover(top);
    await waitFor(() => expect(dot(4)).toHaveAttribute('aria-current', 'true'), { timeout: 6000 }); // the timer
  }, 10000);

  it('is there even when the feed fails', async () => {
    mockApi({ 'GET /home': () => ({ status: 500, body: { error: { code: 'INTERNAL', message: 'x' } } }) });
    renderApp('/');
    expect(await screen.findByRole('region', { name: TOP })).toHaveTextContent('Vignan campus');
  });
});


describe('Home: OLX – Recently Added (real OLX ads, the one product feed)', () => {
  const ad = (o = {}) => ({
    id: 'l1', title: 'Redmi Note 12, 6GB RAM, with box and charger, one year old', price: 8500, priceUnit: 'total', listingType: 'sale',
    condition: 'good', image: { url: 'https://res.cloudinary.com/test-cloud/image/upload/v1/mana-tenali/marketplace/p1.jpg' },
    area: 'Hostels', postedAt: '2026-12-10T04:00:00.000Z', ...o,
  });

  it('shows the newest ads as small cards in a sideways row; a card opens the ad and View All opens OLX', async () => {
    const { calls } = mockApi({
      'GET /marketplace/recent': () =>
        ok({ items: [ad({ id: 'l2', title: 'Hercules bicycle', price: 2500, condition: 'like_new', image: null, area: null }), ad()] }),
    });
    const { router } = renderApp('/');
    const section = await screen.findByRole('region', { name: /^OLX – Recently Added/ });
    expect(within(section).getByText('Discover products posted by users.')).toBeInTheDocument();
    const list = await within(section).findByRole('list', { name: 'OLX – Recently Added' });
    expect(list).toHaveClass('overflow-x-auto', 'snap-x');
    const cards = within(list).getAllByRole('link');
    expect(cards.map((a) => a.getAttribute('href'))).toEqual(['/marketplace/listing/l2', '/marketplace/listing/l1']);
    // Photo, title (two lines at most), price, area and condition; no description and no buttons.
    expect(cards[1]).toHaveTextContent('Redmi Note 12');
    expect(cards[1]).toHaveTextContent('₹8,500');
    expect(cards[1]).toHaveTextContent('Hostels');
    expect(cards[1]).toHaveTextContent('Used');
    expect(cards[1].querySelector('.line-clamp-2')).toHaveTextContent(/^Redmi Note 12/);
    expect(cards[1].querySelector('img')).not.toBeNull();
    expect(cards[0]).toHaveTextContent('Like new');
    expect(cards[0].querySelector('img')).toBeNull(); // no photo: a placeholder, not a broken image
    expect(within(list).queryAllByRole('button')).toHaveLength(0);
    expect(within(section).getByRole('link', { name: /See all|View All/ })).toHaveAttribute('href', '/marketplace');
    // One product request for Home (no second product feed, no Local OLX or Recently viewed lists). Any other ad
    // requests on Home are rental rows (bikes and cars for rent), never OLX products.
    await waitFor(() => expect(calls.some((c) => c.path === '/marketplace/housing')).toBe(true));
    const market = calls.filter((c) => c.path.startsWith('/marketplace'));
    expect(market.filter((c) => c.path === '/marketplace/recent')).toHaveLength(1);
    expect(market.filter((c) => c.path === '/marketplace/home')).toHaveLength(0);
    expect(market.filter((c) => c.path === '/marketplace/listings').every((c) => c.query.listingType === 'rent' && c.query.category === 'vehicles')).toBe(true);

    // After Hostels & Rentals, before Food & Drinks.
    const order = ['Browse categories', /^Hostels & Rentals/, /^OLX – Recently Added/, /^Food & Drinks/].map((name) => screen.getByRole('region', { name }));
    for (let i = 1; i < order.length; i += 1) expect(order[i - 1].compareDocumentPosition(order[i]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    await userEvent.setup().click(cards[1]);
    await waitFor(() => expect(router.state.location.pathname).toBe('/marketplace/listing/l1'));
  });

  it('says so when nothing is listed, and offers to post an ad', async () => {
    mockApi({ 'GET /marketplace/recent': () => ok({ items: [] }) });
    renderApp('/');
    const section = await screen.findByRole('region', { name: /^OLX – Recently Added/ });
    expect(await within(section).findByText('Nothing listed yet')).toBeInTheDocument();
    expect(within(section).getByRole('link', { name: 'Post an ad' })).toHaveAttribute('href', '/marketplace/create');
    expect(within(section).queryByRole('list')).toBeNull();
  });

  it('shows a loading placeholder, then the error with a retry', async () => {
    mockApi({ 'GET /marketplace/recent': () => ({ status: 500, body: { success: false, error: { code: 'INTERNAL_ERROR', message: 'x' } } }) });
    renderApp('/');
    const section = await screen.findByRole('region', { name: /^OLX – Recently Added/ });
    expect(within(section).getByRole('list', { busy: true })).toBeInTheDocument();
    expect(await within(section).findByRole('alert', {}, { timeout: 8000 })).toHaveTextContent("Couldn't load the latest ads.");
    expect(within(section).getByRole('button', { name: 'Try again - OLX – Recently Added' })).toBeInTheDocument();
  }, 10000);
});
