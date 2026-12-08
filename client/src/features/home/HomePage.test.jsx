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
    // The area selector under the name (whole town by default) and the search bar.
    expect(screen.getByRole('combobox', { name: 'Choose your area' })).toHaveValue('');
    expect(screen.getByText('Vignan')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Search ManaVignan' })).toHaveTextContent('Search news, events, ads...');
    expect(screen.getByRole('button', { name: 'Today at Vignan updates' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Ravi Kumar/ })).toHaveAttribute('href', '/profile'); // signed in: the account button

    // Seven shortcuts in the default order (first visit), and More as the eighth cell.
    const grid = screen.getByRole('region', { name: 'Browse categories' });
    const tiles = within(grid).getAllByRole('link');
    expect(tiles.map((a) => a.textContent)).toEqual(['Community', 'Campus news', 'Events', 'Notices', 'Classifieds', 'Hostels & Rentals', 'Food & Drinks']);
    expect(within(grid).getAllByRole('listitem')).toHaveLength(8);
    expect(within(grid).getByRole('link', { name: 'Campus news' })).toHaveAttribute('href', '/news');
    // The Business feature was removed; the old Food & Dining came back as Food & Drinks.
    expect(within(grid).queryByRole('link', { name: 'Food & Dining' })).toBeNull();
    expect(within(grid).queryByRole('link', { name: 'Businesses' })).toBeNull();
    // Hostels & Rentals: one shortcut, to the screen where people choose hostels or rentals.
    expect(within(grid).getByRole('link', { name: 'Hostels & Rentals' })).toHaveAttribute('href', '/hostels-rents');
    expect(within(grid).getByRole('link', { name: 'Food & Drinks' })).toHaveAttribute('href', '/food');
    expect(within(grid).queryAllByText('Soon')).toHaveLength(0);
    expect(screen.queryByRole('region', { name: 'Explore ManaVignan' })).toBeNull();

    // More features lists everything else.
    await userEvent.setup().click(within(grid).getByRole('button', { name: /More features/ }));
    const more = await screen.findByRole('dialog', { name: 'All features' });
    expect(within(more).getByRole('link', { name: /Campus services/ })).toHaveAttribute('href', '/businesses?kind=service');
    expect(within(more).getByRole('link', { name: /Careers/ })).toHaveAttribute('href', '/news?type=opportunity');
    expect(within(more).getByRole('link', { name: /Study corner/ })).toHaveAttribute('href', '/community?kind=study');
    expect(within(more).getByRole('link', { name: /^Health/ })).toHaveAttribute('href', '/businesses');
    expect(within(more).getByRole('link', { name: /Academics/ })).toBeInTheDocument();
    expect(within(more).queryByRole('link', { name: /Local Businesses/ })).toBeNull(); // feature removed
    expect(within(more).queryByRole('link', { name: /Hotels & Stay/ })).toBeNull(); // town feature removed
    expect(within(more).queryByRole('link', { name: /Food & Dining|^Businesses/ })).toBeNull();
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
    expect(within(grid).queryAllByText('Soon')).toHaveLength(0);
    await userEvent.setup().click(within(grid).getByRole('button', { name: /More features/ }));
    const more = await screen.findByRole('dialog', { name: 'All features' });
    await waitFor(() => expect(within(more).getByRole('link', { name: /^Health/ })).toHaveAttribute('href', '/businesses?categoryId=c-health'));
    expect(within(more).getByRole('link', { name: /Academics/ })).toHaveAttribute('href', '/businesses?categoryId=c-edu');
    expect(within(more).queryByText(/Local Businesses|Shopping/)).toBeNull(); // feature removed
    expect(within(more).queryByText('Hotels & Stay')).toBeNull(); // town feature removed
  });

  it('signed-in people see their profile button; Home shows community posts and no business or food sections', async () => {
    const biz = (id, name) => ({
      id, slug: id, name, kind: 'food', category: null, subcategory: null, area: 'Hostels', location: null, photo: null,
      isVerified: true, isSeed: false, ratingAvg: 4.5, ratingCount: 3, isOpenNow: null, contact: {}, updatedAt: '2026-11-25T04:00:00.000Z',
    });
    const post = {
      id: 'p1', kind: 'question', text: 'Where is a good tailor?', photo: null, area: null, business: null,
      author: { id: 'u9', name: 'Lakshmi', avatarUrl: null }, likeCount: 0, commentCount: 0, likedByMe: false, isMine: false,
      isSeed: false, createdAt: '2026-11-25T04:00:00.000Z', editedAt: null,
    };
    mockApi({
      'GET /auth/me': () => ok({ id: 'u1', name: 'Ravi Kumar', email: 'r@example.com', role: 'user', avatarUrl: null, language: 'en', status: 'active' }),
      'GET /home': () =>
        ok({
          banner: [], today: { notices: [], nextEvent: null }, nearby: { mode: 'all', items: [] }, offers: [], events: [], news: [],
          food: [biz('b1', 'Padma Meals')],
          featured: [biz('b2', 'Sri Hardware')],
          community: [post],
        }),
    });
    renderApp('/');
    expect(await screen.findByRole('link', { name: 'Your profile (Ravi Kumar)' })).toHaveAttribute('href', '/profile');
    const community = await screen.findByRole('region', { name: /From the community/ });
    // The API still sends these lists; Home no longer shows them (Business and Food features removed).
    expect(screen.queryByRole('region', { name: /Popular restaurants/ })).toBeNull();
    expect(screen.queryByRole('region', { name: /Verified businesses/ })).toBeNull();
    expect(screen.queryByText('Padma Meals')).toBeNull();
    expect(within(community).getAllByText('Where is a good tailor?')[0]).toBeVisible();
    // A compact card: author and short text open the post; Like and Comment below.
    const cards = within(community).getByRole('list', { name: /From the community/ });
    const card = within(cards).getByRole('link', { name: /Lakshmi.*Where is a good tailor\?/ });
    expect(card).toHaveAttribute('href', '/community/p1');
    expect(within(card).getByText('Where is a good tailor?')).toHaveClass('line-clamp-3'); // no photo: up to three lines
    const visibleCard = card.closest('article');
    expect(within(visibleCard).getByRole('button', { name: /Like/ })).toBeInTheDocument();
    expect(within(visibleCard).getByRole('link', { name: /comment/i })).toHaveAttribute('href', '/community/p1#comments');
    expect(within(community).getByRole('link', { name: /See all/ })).toHaveAttribute('href', '/community');
    // Once for people and screen readers: the ticker's repeated cards are hidden and not focusable.
    expect(screen.getAllByRole('link', { name: /Where is a good tailor\?/ })).toHaveLength(1);
    const repeats = screen.getAllByText('Where is a good tailor?').map((el) => el.closest('li'));
    expect(repeats.slice(1).every((li) => li.getAttribute('aria-hidden') === 'true' && li.querySelector('a').tabIndex === -1)).toBe(true);
    expect(screen.queryByRole('region', { name: /News & Updates/ })).not.toHaveTextContent('Where is a good tailor?');
    // Order: shortcuts, Community, Hostels & Rentals, Local OLX, Home Repairs & Services, News & Updates.
    const olx = await screen.findByRole('region', { name: /Local OLX/ });
    // Second-hand categories open their ads; hostels and rentals are not in this row.
    expect(within(within(olx).getByRole('list')).getAllByRole('link').map((l) => [l.textContent, l.getAttribute('href')])).toEqual([
      ['Used Bikes', '/marketplace/category/vehicles?subcategory=motorcycles'],
      ['Second Hand Cars', '/marketplace/category/vehicles?subcategory=cars'],
      ['Second Hand Mobiles', '/marketplace/category/mobiles'],
      ['Electronics', '/marketplace/category/electronics'],
      ['Furniture', '/marketplace/category/furniture'],
      ['Home Appliances', '/marketplace/category/household'],
    ]);
    expect(within(olx).getByRole('link', { name: /See all/ })).toHaveAttribute('href', '/marketplace');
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
    const order = ['Browse categories', /From the community/, /^Hostels & Rentals/, /Local OLX/, /Home Repairs & Services/, /News & Updates/].map((name) => screen.getByRole('region', { name }));
    for (let i = 1; i < order.length; i += 1) {
      expect(order[i - 1].compareDocumentPosition(order[i]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
    expect(screen.queryByRole('region', { name: /Active offers/ })).toBeNull(); // empty sections are hidden
  });

  it('Business Support offers the contact page when no support number is configured; the area selector changes the area', async () => {
    renderApp('/');
    const support = await screen.findByRole('region', { name: 'Campus services' });
    expect(within(support).getByText(/Campus services keep student life running/)).toBeInTheDocument();
    expect(within(support).getByRole('link', { name: 'Get help listing' })).toHaveAttribute('href', '/suggest');
    expect(within(support).queryByRole('link', { name: /Call us|WhatsApp/ })).toBeNull(); // no made-up numbers
    // No speech recognition in this browser: no microphone button.
    expect(screen.queryByRole('button', { name: 'Search by voice' })).toBeNull();
    await userEvent.setup().selectOptions(screen.getByRole('combobox', { name: 'Choose your area' }), 'Hostels');
    expect(JSON.parse(window.localStorage.getItem('mt.area'))).toBe('Hostels');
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
    for (const label of ['Post', 'Saved', 'Profile']) {
      expect(within(nav).getByRole('link', { name: label })).toBeInTheDocument();
    }
  });

  it('switches the UI to Telugu from the menu and remembers it', async () => {
    renderApp('/');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Open menu' }));
    await user.click(screen.getByRole('button', { name: 'తెలుగు' }));
    expect(await screen.findAllByText('మనవిజ్ఞాన్')).not.toHaveLength(0);
    expect(screen.getAllByRole('link', { name: 'కార్యక్రమాలు' }).length).toBeGreaterThan(0);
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
      Classifieds: '/marketplace',
      Community: '/community',
      News: '/news',
      Services: '/businesses?kind=service',
      Offers: '/offers',
      Events: '/events',
      Saved: '/saved',
      'My ads': '/marketplace/my-listings',
      'My businesses & services': '/manage',
      'Help & support': '/suggest',
      'About ManaVignan': '/about',
    });
    // only the page we are on is marked
    expect(within(drawer).getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page');
    expect(within(drawer).getAllByRole('link').filter((a) => a.getAttribute('aria-current') === 'page')).toHaveLength(1);
    // no admin entry for a regular user, and no duplicate entries
    expect(within(drawer).queryByRole('link', { name: 'Admin' })).toBeNull();
    expect(new Set(Object.keys(links)).size).toBe(within(drawer).getAllByRole('link').length);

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
  id: 'n1', slug: 'water-cut', title: 'No water supply in ward 12', summary: 'Pipeline repair from 6 am to 11 am.', type: 'water', category: null,
  coverImage: null, sourceName: 'Municipal water works', sourceUrl: null, publishedAt: '2026-11-25T04:00:00.000Z', updatedAt: '2026-11-25T04:00:00.000Z',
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
  today: { notices: [newsItem({ id: 'n2', slug: 'road-work', title: 'Road work on On campus', type: 'traffic', sourceName: 'Traffic Police' })], nextEvent: eventItem() },
  nearby: { mode: 'area', area: 'Hostels', items: [businessItem({ contact: { phone: '+91 90000 00001', whatsapp: '9000000001' }, location: { lat: 16.24, lng: 80.64 } })] },
  offers: [offerItem()],
  events: [eventItem()],
  news: [newsItem({ id: 'n3', slug: 'library', title: 'Library reading week', summary: 'Free reading sessions all week at the town library.', type: 'news', isPinned: false })],
  ...o,
});
const HERO = 'Highlights at Vignan';
const HAPPENING = "What's Happening at Vignan";

describe('Home feed (GET /home)', () => {
  it('shows the hero, What\'s Happening, Explore, Campus news and notices and the sections, with links to each item and list', async () => {
    window.localStorage.setItem('mt.area', JSON.stringify('Hostels'));
    const { calls } = mockApi({ 'GET /home': () => ok(feed()) });
    renderApp('/');
    // Hero carousel: the real banner items, each with its place, title and line under it.
    const hero = await screen.findByRole('region', { name: HERO });
    const slides = within(hero).getAllByRole('link');
    expect(slides.map((a) => a.getAttribute('href'))).toEqual(['/news/water-cut', '/events/food-festival']) // offers lead the top banner instead;
    expect(slides[0]).toHaveTextContent('Vignan');
    expect(slides[1]).toHaveTextContent(/On campus.*Andhra Food Festival.*29 Nov 2026, School Grounds/);
    expect(within(hero).getAllByRole('button', { name: /^Show highlight \d of 2$/ })).toHaveLength(2);
    expect(within(hero).getByRole('button', { name: 'Show highlight 1 of 2' })).toHaveAttribute('aria-current', 'true');
    await userEvent.setup().click(within(hero).getByRole('button', { name: 'Pause highlights' }));
    expect(within(hero).getByRole('button', { name: 'Play highlights' })).toBeInTheDocument();

    // What's Happening: events and offers in turns, with badges and real dates and places. No news here.
    const happening = screen.getByRole('region', { name: HAPPENING });
    const cards = within(happening).getAllByRole('link').filter((a) => a.getAttribute('href') !== '/discover');
    expect(cards.map((a) => a.getAttribute('href'))).toEqual(['/events/food-festival', '/offers/o1']);
    expect(cards[0]).toHaveTextContent(/Event.*Andhra Food Festival.*29 Nov 2026.*On campus/);
    expect(cards[1]).toHaveTextContent(/Offer.*Free sweet with family meals.*Padma Meals/);
    expect(within(happening).queryByText('Library reading week')).toBeNull();
    expect(within(happening).getByRole('link', { name: /See all/ })).toHaveAttribute('href', '/discover');

    const today = screen.getByRole('region', { name: /News & Updates/ });
    expect(within(today).getByRole('link', { name: /See all/ })).toHaveAttribute('href', '/news');
    const notice = within(today).getByRole('link', { name: /Road work on On campus/ });
    expect(notice).toHaveAttribute('href', '/news/road-work');
    expect(within(notice).getByText(/Traffic Police, /)).toBeInTheDocument();
    expect(within(today).getByRole('link', { name: /Next event/ })).toHaveAttribute('href', '/events/food-festival');
    // News appears once, here, as a headline only (no summary), linking to its page.
    const headline = within(today).getByRole('link', { name: 'Library reading week' });
    expect(headline).toHaveAttribute('href', '/news/library');
    expect(headline).toHaveTextContent(/^Library reading week$/);
    expect(screen.getAllByText('Library reading week')).toHaveLength(1);
    expect(screen.queryByText(/Free reading sessions/)).toBeNull();

    // No nearby-businesses section (Business feature removed), even when the API sends one.
    expect(screen.queryByRole('region', { name: /Businesses in Hostels/ })).toBeNull();
    // No ManaVignan sign-off at the bottom of Home.
    expect(screen.queryByText('Made in Tenali, for Tenali')).toBeNull();
    expect(document.querySelector('main')?.textContent ?? '').not.toMatch(/MANA\s*TENALI/);
    // Offers, events and news now appear once, in What's Happening (no separate lists).
    expect(screen.queryByRole('region', { name: /Active offers|Upcoming events|Latest news/ })).toBeNull();
    expect(calls.find((c) => c.path === '/home').query).toEqual({ area: 'Hostels' });
  });

  it('hides the banner and empty sections; Campus news and notices says when there is nothing', async () => {
    mockApi({ 'GET /home': () => ok(feed({ banner: [], today: { notices: [], nextEvent: null }, nearby: { mode: 'all', items: [] }, offers: [], events: [], news: [] })) });
    renderApp('/');
    expect(await screen.findByText('No updates right now. Check back later.')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: HERO })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: HAPPENING })).not.toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Browse categories' })).toBeInTheDocument();
  });

  it('shows news only in Campus news and notices when there are no events or offers', async () => {
    mockApi({ 'GET /home': () => ok(feed({ banner: [], today: { notices: [], nextEvent: null }, offers: [], events: [] })) });
    renderApp('/');
    const today = await screen.findByRole('region', { name: /News & Updates/ });
    expect(within(today).getByRole('link', { name: 'Library reading week' })).toHaveAttribute('href', '/news/library');
    expect(within(today).queryByText('No updates right now. Check back later.')).toBeNull();
    expect(screen.queryByRole('region', { name: HAPPENING })).not.toBeInTheDocument();
    expect(screen.getAllByText('Library reading week')).toHaveLength(1);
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
    let title = 'Old water notice';
    const { calls } = mockApi({ 'GET /home': () => ok(feed({ news: [newsItem({ id: 'n9', slug: 'x', title, type: 'news', isPinned: false })] })) });
    const first = renderApp('/');
    expect(await screen.findByRole('link', { name: 'Old water notice' })).toBeInTheDocument();
    first.unmount();

    // Next visit: the saved copy is on screen before the request returns.
    let release;
    title = 'New water notice';
    mockApi({
      'GET /home': () => new Promise((resolve) => { release = () => resolve(ok(feed({ news: [newsItem({ id: 'n9', slug: 'x', title, type: 'news', isPinned: false })] }))); }),
    });
    renderApp('/');
    expect(await screen.findByRole('link', { name: 'Old water notice' })).toBeInTheDocument();
    expect(screen.queryByText('Loading...')).toBeNull();
    await waitFor(() => expect(release).toBeTypeOf('function'));
    release();
    expect(await screen.findByRole('link', { name: 'New water notice' })).toBeInTheDocument();
    expect(calls.length).toBeGreaterThan(0);
  });

  it('says so when the server is slow, without blocking the shortcuts', async () => {
    mockApi({ 'GET /home': () => new Promise(() => {}) }); // never answers
    renderApp('/');
    expect(await screen.findByRole('region', { name: 'Browse categories' })).toBeInTheDocument();
    expect(await screen.findByText(/taking longer than usual/, {}, { timeout: 7000 })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Campus news' })).toHaveAttribute('href', '/news');
  }, 12000);

  it('keeps tiles and search working when the feed fails, with a retry', async () => {
    let fail = true;
    mockApi({ 'GET /home': () => (fail ? { status: 500, body: { success: false, error: { code: 'INTERNAL_ERROR', message: 'x' } } } : ok(feed())) });
    renderApp('/');
    const retry = await screen.findByRole('button', { name: 'Try again' });
    expect(screen.getByRole('button', { name: 'Search ManaVignan' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Browse categories' })).toBeInTheDocument();
    fail = false;
    await userEvent.setup().click(retry);
    expect(await screen.findByRole('region', { name: HERO })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: HAPPENING })).toBeInTheDocument();
  });

  it('has Telugu labels', async () => {
    mockApi({ 'GET /home': () => ok(feed()) });
    await i18n.changeLanguage('te');
    renderApp('/');
    expect(await screen.findByRole('region', { name: /వార్తలు & అప్‌డేట్స్/ })).toBeInTheDocument();
    expect(screen.getByText('తదుపరి కార్యక్రమం')).toBeInTheDocument();
  });
});

describe('Home showcase: upcoming events, otherwise the campus banners (one carousel)', () => {
  const future = (o = {}) =>
    eventItem({
      id: 'e9', slug: 'kite-festival', title: 'Sankranti Kite Festival', description: 'Kites, music and food stalls by the canal.',
      startAt: '2030-01-14T03:30:00.000Z', endAt: '2030-01-14T12:30:00.000Z', startLocal: '2030-01-14T09:00', endLocal: '2030-01-14T18:00',
      venue: { name: 'Canal Grounds', address: 'x', area: 'Hostels' }, ...o,
    });

  it('shows real upcoming events (name, date, time, venue, description) in the showcase in place of the places', async () => {
    mockApi({ 'GET /home': () => ok(feed({ events: [future()], banner: [{ type: 'event', item: future() }] })) });
    renderApp('/');
    const lead = await screen.findByRole('region', { name: 'Happening at Vignan' });
    const card = within(lead).getByRole('link', { name: /Sankranti Kite Festival/ });
    expect(card).toHaveAttribute('href', '/events/kite-festival');
    expect(card).toHaveTextContent(/Mon, 14 Jan, 9:00 am – 6:00 pm/);
    expect(card).toHaveTextContent(/Canal Grounds, Hostels. Kites, music and food stalls/);
    // The same carousel as the places: a slide, in a carousel, with its heading.
    expect(lead).toHaveAttribute('aria-roledescription', 'carousel');
    expect(within(lead).getByRole('heading', { name: 'Happening at Vignan' })).toBeInTheDocument();
    expect(within(lead).getByRole('link', { name: /All events/ })).toHaveAttribute('href', '/events');
    expect(screen.queryByRole('region', { name: 'Explore ManaVignan' })).toBeNull();
    // Not repeated in What's Happening or the highlights.
    expect(screen.getAllByText('Sankranti Kite Festival')).toHaveLength(1);
  });

  it('shows the campus banners when there are no upcoming events (ended and cancelled ones do not count)', async () => {
    mockApi({ 'GET /home': () => ok(feed({ events: [eventItem(), future({ id: 'e8', isCancelled: true })] })) });
    renderApp('/');
    expect(await screen.findByRole('region', { name: 'Explore ManaVignan' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Happening at Vignan' })).toBeNull();
  });

  it('shows the places when the feed fails', async () => {
    mockApi({ 'GET /home': () => ({ status: 500, body: { error: { code: 'INTERNAL', message: 'x' } } }) });
    renderApp('/');
    expect(await screen.findByRole('region', { name: 'Explore ManaVignan' })).toBeInTheDocument();
  });
});

describe('Home top banner', () => {
  const TOP = 'Offers and campus';
  const slideTitles = (region) => within(region).getAllByRole('group', { hidden: false }).length;
  const realSlides = (region) => [...region.querySelectorAll('[aria-roledescription="slide"]')];

  it('shows genuine campus photos (credited) and marked placeholders when there are no offers', async () => {
    mockApi({ 'GET /home': () => ok(feed({ offers: [] })) });
    renderApp('/');
    expect(await screen.findByText(/Good (morning|afternoon|evening), Ravi/)).toBeInTheDocument();
    const top = await screen.findByRole('region', { name: TOP });
    const slides = realSlides(top);
    expect(slides.map((li) => li.querySelector('a .font-display').textContent)).toEqual(['Vignan campus', 'Innovation at Vignan', 'NTR Library', 'Sports grounds']);
    expect(slides[0]).toHaveTextContent('Photo: Vin09, CC BY-SA 4.0');
    expect(slides[0].querySelector('img').getAttribute('src')).toBe('/assets/manavignan/campus/vignan-academic-building-960.webp');
    expect(slides[0].querySelector('img')).toHaveAttribute('loading', 'eager');
    expect(slides[2]).toHaveTextContent('Photo coming soon'); // no licensed library photo yet
    expect(slides[2]).not.toHaveTextContent('Photo:');
    expect(within(top).getAllByRole('button', { name: /^Show highlight \d of 4$/ })).toHaveLength(4);
    expect(slideTitles(top)).toBe(1); // one dot group
  });

  it('leads with live offers (title, deal, business, validity, action), then the campus; expired offers never show', async () => {
    const live = offerItem({ id: 'o7', title: 'Student meal combo', discountLabel: '20% off', validTo: '2099-01-01T18:29:59.999Z', validToDate: '2099-01-01' });
    const expired = offerItem({ id: 'o8', title: 'Old deal', validTo: '2020-01-01T18:29:59.999Z', validToDate: '2020-01-01' });
    mockApi({ 'GET /home': () => ok(feed({ offers: [live, expired] })) });
    renderApp('/');
    const top = await screen.findByRole('region', { name: TOP });
    await waitFor(() => expect(realSlides(top)).toHaveLength(5));
    const first = realSlides(top)[0];
    expect(first).toHaveTextContent(/Offer · 20% off.*Student meal combo.*Padma Meals · Valid till 1 Jan 2099.*View offer/);
    expect(within(first).getByRole('link')).toHaveAttribute('href', '/offers/o7');
    expect(within(top).queryByText('Old deal')).toBeNull();
    // Offers are not repeated in the highlights further down.
    expect(within(screen.getByRole('region', { name: 'Highlights at Vignan' })).queryByText('Free sweet with family meals')).toBeNull();
  });

  it('moves on by itself, and by the arrows and dots; it can be paused', async () => {
    mockApi({ 'GET /home': () => ok(feed({ offers: [] })) });
    renderApp('/');
    const top = await screen.findByRole('region', { name: TOP });
    const user = userEvent.setup();
    const dot = (n) => within(top).getByRole('button', { name: `Show highlight ${n} of 4` });
    expect(dot(1)).toHaveAttribute('aria-current', 'true');
    await user.click(within(top).getByRole('button', { name: 'Next slide' }));
    expect(dot(2)).toHaveAttribute('aria-current', 'true');
    await user.click(dot(4));
    expect(dot(4)).toHaveAttribute('aria-current', 'true');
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

