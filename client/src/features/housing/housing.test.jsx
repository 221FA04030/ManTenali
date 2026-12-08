import { describe, it, expect } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderApp } from '../../test/render.jsx';
import { mockApi, ok, sampleUser, signedOut } from '../../test/mockApi.js';

const page = (items, meta = {}) => ok(items, { page: 1, limit: 20, total: items.length, totalPages: 1, ...meta });

const hostel = {
  id: 'h1',
  title: 'Sri Sai boys hostel near main gate',
  price: 6500,
  priceUnit: 'month',
  negotiable: false,
  listingType: 'rent',
  category: 'hostels',
  subcategory: 'student-hostels',
  displayCategory: 'hostels',
  condition: null,
  image: null,
  location: { area: 'Near campus', city: 'Guntur' },
  featured: false,
  status: 'active',
  postedAt: '2026-12-01T00:00:00.000Z',
  attributes: { hostelFor: 'boys', sharing: 'shared', food: 'included', ac: 'non_ac', facilities: ['wifi', 'laundry', 'hot_water', 'cctv'], availability: 'few_left', distanceKm: 0.8, postedBy: 'owner' },
  hasWhatsapp: true,
};

const flat = {
  ...hostel,
  id: 'r1',
  title: '2BHK flat for rent in Vadlamudi',
  price: 9000,
  category: 'rooms',
  subcategory: 'flats-rent',
  displayCategory: 'rooms',
  location: { area: 'Vadlamudi', city: 'Guntur' },
  attributes: { bedrooms: 2, furnishing: 'semi_furnished', deposit: 20000, postedBy: 'broker' },
  hasWhatsapp: false,
};

const lastList = (calls) => calls.filter((c) => c.path === '/marketplace/listings').at(-1).query;

describe('Hostels & Rentals', () => {
  it('Home -> Hostels & Rentals -> a type -> its listings -> the ad page', async () => {
    const { calls } = mockApi({ 'GET /marketplace/listings': () => page([hostel]), 'GET /favorites': () => ok([]) });
    renderApp('/hostels-rents');
    expect(await screen.findByRole('heading', { name: 'Hostels & Rentals', level: 1 })).toBeInTheDocument();
    // Two large photo cards, each with its types.
    const hostels = screen.getByRole('region', { name: 'Hostels' });
    const rents = screen.getByRole('region', { name: 'Houses for Rent' });
    expect(within(within(hostels).getByRole('list')).getAllByRole('link').map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
      ['Boys Hostels', '/hostels?type=boys'],
      ['Girls Hostels', '/hostels?type=girls'],
      ['PG Accommodation', '/hostels?type=pg'],
    ]);
    expect(within(within(rents).getByRole('list')).getAllByRole('link').map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
      ['Single Rooms', '/rents?type=rooms'],
      ['Shared Rooms', '/rents?type=shared'],
      ['Apartments', '/rents?type=flats'],
      ['Independent Houses', '/rents?type=houses'],
    ]);
    expect(within(rents).getByRole('link', { name: 'Browse rentals' })).toHaveAttribute('href', '/rents');
    expect(within(rents).getByRole('link', { name: 'Post a property' })).toHaveAttribute('href', '/marketplace/create?category=rooms');

    await userEvent.setup().click(within(hostels).getByRole('link', { name: 'Girls Hostels' }));
    expect(await screen.findByRole('heading', { name: 'Girls Hostels', level: 1 })).toBeInTheDocument();
    await waitFor(() => expect(lastList(calls)).toMatchObject({ category: 'hostels', hostelFor: 'girls' }));
    expect(await screen.findByRole('link', { name: 'Sri Sai boys hostel near main gate' })).toHaveAttribute('href', '/marketplace/listing/h1');
  });
});

describe('Hostels', () => {
  it('shows hostel types, and cards with fee, place, distance, details, availability, Call and WhatsApp (the card opens the ad)', async () => {
    const { calls } = mockApi({ 'GET /marketplace/listings': () => page([hostel]), 'GET /favorites': () => ok([]) });
    renderApp('/hostels');
    expect(await screen.findByRole('heading', { name: 'Hostels', level: 1 })).toBeInTheDocument();
    const tiles = screen.getByRole('navigation', { name: 'Hostel types' });
    expect(within(tiles).getAllByRole('button').map((b) => b.textContent)).toEqual([
      'All Hostels',
      'Boys Hostels',
      'Girls Hostels',
      'PG Accommodations',
      'Student Hostels',
      'Shared Hostel Rooms',
      'Hostel Facilities',
    ]);
    await waitFor(() => expect(lastList(calls)).toMatchObject({ category: 'hostels' }));

    const card = (await screen.findByText('Sri Sai boys hostel near main gate')).closest('article');
    expect(card).toHaveTextContent('₹6,500 / month');
    expect(card).toHaveTextContent('Near campus · 0.8 km from campus');
    expect(card).toHaveTextContent('For boys · Shared room · Food included · Non-AC');
    expect(within(card).queryByRole('list', { name: 'Facilities' })).toBeNull(); // compact card: facilities are on the ad's page
    expect(card).toHaveTextContent('Few beds left');
    expect(within(card).getByRole('link', { name: 'Sri Sai boys hostel near main gate' })).toHaveAttribute('href', '/marketplace/listing/h1');
    // The reference card layout: Call (named "Contact owner" until the number is shown) and WhatsApp; no separate View details.
    expect(within(card).getByRole('button', { name: 'Contact owner - Sri Sai boys hostel near main gate' })).toHaveTextContent('Call');
    expect(within(card).getByRole('button', { name: 'Contact owner - Sri Sai boys hostel near main gate' })).toBeInTheDocument();
    expect(within(card).getByRole('button', { name: 'WhatsApp - Sri Sai boys hostel near main gate' })).toBeInTheDocument();
    // Owners list a hostel from here (in the Hostels category).
    expect(screen.getByRole('link', { name: 'List your hostel' })).toHaveAttribute('href', '/marketplace/create?category=hostels');

    await userEvent.setup().click(within(tiles).getByRole('button', { name: 'Boys Hostels' }));
    expect(await screen.findByRole('heading', { name: 'Boys Hostels', level: 1 })).toBeInTheDocument();
    await waitFor(() => expect(lastList(calls)).toMatchObject({ category: 'hostels', hostelFor: 'boys' }));
  });

  it('filters by boys / girls, budget, food, AC, room type, and facilities, with removable chips (Full places are never listed)', async () => {
    const { calls } = mockApi({ 'GET /marketplace/listings': () => page([hostel]), 'GET /favorites': () => ok([]) });
    renderApp('/hostels');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Filters' }));
    const sheet = await screen.findByRole('dialog', { name: 'Filters' });
    for (const name of ['Girls', 'Up to ₹5,000', 'Food available', 'AC', 'Single room', 'Wi-Fi', 'Laundry']) {
      await user.click(within(sheet).getByRole('button', { name }));
    }
    await user.click(within(sheet).getByRole('button', { name: 'Price: low to high' }));
    await user.click(within(sheet).getByRole('button', { name: 'Show results' }));
    await waitFor(() =>
      expect(lastList(calls)).toMatchObject({
        category: 'hostels',
        hostelFor: 'girls',
        maxPrice: '5000',
        food: 'true',
        ac: 'ac',
        sharing: 'single',
        facilities: 'wifi,laundry',
        sort: 'price_asc',
      }),
    );
    expect(screen.getByRole('button', { name: 'Filters (7)' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Remove filter: Laundry' }));
    await waitFor(() => expect(lastList(calls).facilities).toBe('wifi'));
    // "Hostel Facilities" opens the filters.
    await user.click(screen.getByRole('button', { name: 'Hostel Facilities' }));
    expect(await screen.findByRole('dialog', { name: 'Filters' })).toBeInTheDocument();
  });

  it('visitors who are not signed in are asked to log in first (as everywhere in the app)', async () => {
    mockApi({ 'GET /auth/me': signedOut, 'GET /marketplace/listings': () => page([hostel]) });
    renderApp('/hostels');
    expect(await screen.findByText('Log in to see what\'s happening at Vignan.')).toBeInTheDocument();
  });

  it('reveals the number for a signed-in person', async () => {
    const { calls } = mockApi({
      'GET /marketplace/listings': () => page([hostel]),
      'GET /favorites': () => ok([]),
      'POST /marketplace/listings/h1/contact': () => ok({ phone: '9876543210', whatsapp: '9876543210' }),
    });
    renderApp('/hostels');
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Contact owner - Sri Sai boys hostel near main gate' }));
    expect(await screen.findByRole('link', { name: /Call 9876543210/ })).toHaveAttribute('href', 'tel:9876543210');
    expect(screen.getByRole('link', { name: 'WhatsApp - Sri Sai boys hostel near main gate' }).getAttribute('href')).toMatch(/^https:\/\/wa\.me\/919876543210\?text=/);
    expect(calls.some((c) => c.method === 'POST' && c.path === '/marketplace/listings/h1/contact')).toBe(true);
  });

  it('shows an empty state with a way to list a hostel, and an error with Retry', async () => {
    let fail = true;
    mockApi({
      'GET /marketplace/listings': () => (fail ? { status: 500, body: { success: false, error: { code: 'INTERNAL', message: 'x' } } } : page([])),
    });
    renderApp('/hostels');
    const retry = await screen.findByRole('button', { name: /Try again|Retry/ }, { timeout: 4000 });
    fail = false;
    await userEvent.setup().click(retry);
    expect(await screen.findByText('No hostels found')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'List your hostel' })).toHaveLength(2); // empty state and the floating button
  });
});

describe('Rents', () => {
  it('shows rental types and property cards, and filters by rent, BHK, furnishing, house / flat and owner / broker', async () => {
    const { calls } = mockApi({ 'GET /marketplace/listings': () => page([flat]), 'GET /favorites': () => ok([]) });
    renderApp('/rents');
    expect(await screen.findByRole('heading', { name: 'Rents', level: 1 })).toBeInTheDocument();
    const tiles = screen.getByRole('navigation', { name: 'Rental types' });
    expect(within(tiles).getAllByRole('button').map((b) => b.textContent)).toEqual([
      'All Rentals',
      'Houses for Rent',
      'Individual Rooms',
      'Shared Rooms',
      'Flats / Apartments',
      'Student Rental Accommodation',
      'Commercial Spaces',
    ]);
    const card = (await screen.findByText('2BHK flat for rent in Vadlamudi')).closest('article');
    expect(card).toHaveTextContent('₹9,000 / month');
    expect(card).toHaveTextContent('2 BHK · Semi-furnished'); // deposit and owner / broker are on the ad's page
    expect(within(card).queryByRole('button', { name: /WhatsApp/ })).toBeNull(); // no WhatsApp number given
    expect(screen.getByRole('link', { name: 'Post a property' })).toHaveAttribute('href', '/marketplace/create?category=rooms');

    const user = userEvent.setup();
    await user.click(within(tiles).getByRole('button', { name: 'Flats / Apartments' }));
    await waitFor(() => expect(lastList(calls)).toMatchObject({ category: 'rooms', subcategory: 'flats-rent' }));
    await user.click(within(tiles).getByRole('button', { name: 'All Rentals' }));
    await user.click(screen.getByRole('button', { name: 'Filters' }));
    const sheet = await screen.findByRole('dialog', { name: 'Filters' });
    for (const name of ['₹5,000 – ₹10,000', '3+ BHK', 'Furnished', 'Independent house', 'Owner']) {
      await user.click(within(sheet).getByRole('button', { name }));
    }
    await user.click(within(sheet).getByRole('button', { name: 'Show results' }));
    await waitFor(() =>
      expect(lastList(calls)).toMatchObject({ category: 'rooms', minPrice: '5000', maxPrice: '10000', bhk: '3', furnishing: 'furnished', subcategory: 'houses-rent', postedBy: 'owner' }),
    );
  });

  it('old marketplace links to the hostel and rental categories open their own screens', async () => {
    mockApi({ 'GET /marketplace/listings': () => page([]), 'GET /marketplace/categories': () => ok({ categories: [] }) });
    const { router } = renderApp('/marketplace/category/rooms');
    expect(await screen.findByRole('heading', { name: 'Rents', level: 1 })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/rents');
  });
});

describe('posting', () => {
  it('"List your hostel" opens the ad form with Hostels & PG chosen; the owner gives a street / landmark and their name', async () => {
    const cats = {
      categories: [
        { key: 'mobiles', name: { en: 'Mobiles', te: null }, icon: 'smartphone', legacy: false, separate: false, listingTypes: ['sale'], condition: true, attributes: [], required: [], subcategories: [{ key: 'smartphones', name: { en: 'Smartphones', te: null } }] },
        {
          key: 'hostels',
          name: { en: 'Hostels & PG', te: null },
          icon: 'bed-double',
          legacy: false,
          separate: true,
          listingTypes: ['rent'],
          condition: false,
          attributes: [{ key: 'facilities', type: 'multi', options: ['wifi', 'laundry'], when: null }],
          required: [],
          subcategories: [{ key: 'student-hostels', name: { en: 'Student Hostels', te: null }, listingType: 'rent' }],
        },
      ],
      conditions: [],
      priceUnits: { rent: ['month'] },
      declarations: {},
      listingDays: 60,
      maxPhotos: 10,
    };
    const { calls } = mockApi({
      'GET /auth/me': () => ok(sampleUser()),
      'GET /marketplace/categories': () => ok(cats),
      'POST /marketplace/listings': ({ body }) => ({ status: 201, body: ok({ ...hostel, ...body, id: 'new1', status: 'pending' }) }),
      'GET /marketplace/mine': () => ok([]),
      'GET /favorites': () => ok([]),
    });
    renderApp('/marketplace/create?category=hostels');
    expect(await screen.findByText('Hostels & PG')).toBeInTheDocument();
    expect(screen.queryByText('Mobiles')).toBeNull(); // the category grid is skipped

    // An owner lists a hostel: name, type, fee, facilities, full address and the owner's name and phone.
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Student Hostels' }));
    await user.click(screen.getByRole('button', { name: 'Next' }));
    await user.click(await screen.findByRole('button', { name: 'Next' })); // photos are optional
    await user.type(await screen.findByLabelText(/^Title/), 'Sri Sai boys hostel');
    await user.type(screen.getByLabelText(/^Description/), 'Clean rooms with meals and Wi-Fi near the campus.');
    await user.type(screen.getByLabelText(/^Rent/), '6500');
    await user.click(screen.getByText('Wi-Fi'));
    await user.click(screen.getByRole('button', { name: 'Next' }));
    await user.type(await screen.findByLabelText(/^Area or village/), 'Vadlamudi');
    await user.type(screen.getByLabelText('Street / landmark'), 'Near the main gate, 2nd lane');
    await user.type(screen.getByLabelText(/^Phone number/), '9876543210');
    await user.type(screen.getByLabelText("Owner's name"), 'Ramesh Babu');
    await user.click(screen.getByRole('button', { name: 'Next' }));
    await user.click(await screen.findByRole('button', { name: 'Submit for review' }));
    await waitFor(() => expect(calls.some((c) => c.method === 'POST' && c.path === '/marketplace/listings')).toBe(true));
    expect(calls.find((c) => c.method === 'POST' && c.path === '/marketplace/listings').body).toMatchObject({
      title: 'Sri Sai boys hostel',
      category: 'hostels',
      subcategory: 'student-hostels',
      price: 6500,
      priceUnit: 'month',
      attributes: { facilities: ['wifi'] },
      location: { area: 'Vadlamudi', line: 'Near the main gate, 2nd lane' },
      contact: { phone: '9876543210', name: 'Ramesh Babu' },
      submit: true,
    });
  });
});

describe('ad page', () => {
  it('a hostel ad offers Contact owner (no Make an offer) and shows the number with call and WhatsApp', async () => {
    const detail = { ...hostel, description: 'Rooms with meals.', images: [], seller: { id: 'u9', name: 'Lakshmi' }, isMine: false };
    mockApi({
      'GET /marketplace/listings/:id': () => ok(detail),
      'GET /marketplace/categories': () => ok({ categories: [] }),
      'GET /marketplace/sellers/:id/listings': () => page([]),
      'GET /favorites': () => ok([]),
      'POST /marketplace/listings/h1/contact': () => ok({ phone: '9876543210', whatsapp: '9876543210' }),
    });
    renderApp('/marketplace/listing/h1');
    const contact = await screen.findByRole('button', { name: 'Contact owner' });
    expect(screen.queryByRole('button', { name: /Make an offer/ })).toBeNull();
    expect(screen.getByText('Posted by')).toBeInTheDocument();
    await userEvent.setup().click(contact);
    expect(await screen.findByRole('link', { name: 'Call 9876543210' })).toHaveAttribute('href', 'tel:9876543210');
    expect(screen.getByRole('link', { name: /WhatsApp/ }).getAttribute('href')).toMatch(/^https:\/\/wa\.me\/919876543210/);
  });
});

describe("Home's Hostels & Rentals row", () => {
  const owned = (l, name) => ({ ...l, owner: { name } });
  const region = () => screen.findByRole('region', { name: /^Hostels & Rentals/ });

  it('shows real approved listings: photo, name, rent, place and distance, room type, availability and owner; each opens its page', async () => {
    mockApi({
      'GET /home': () => ok({ community: [] }),
      'GET /marketplace/housing': () => ok({ items: [owned(hostel, 'Ramesh'), owned({ ...flat, attributes: { ...flat.attributes, availability: 'available' } }, 'Lakshmi')] }),
    });
    renderApp('/');
    const row = await region();
    expect(row).toHaveTextContent('Find a place to stay near your college.');
    expect(within(row).getByRole('link', { name: /See all/ })).toHaveAttribute('href', '/hostels-rents');
    await within(row).findByRole('link', { name: /Sri Sai boys hostel/ });
    const cards = within(row).getAllByRole('listitem');
    expect(cards).toHaveLength(3); // two listings and "Own a hostel or a house?"
    const h = within(cards[0]).getByRole('link');
    expect(h).toHaveAttribute('href', '/marketplace/listing/h1');
    for (const text of ['Sri Sai boys hostel near main gate', '₹6,500', 'Near campus · 0.8 km from campus', 'Shared', 'Few beds left', 'Owner: Ramesh']) expect(h).toHaveTextContent(text);
    expect(h.querySelector('img').getAttribute('src')).toMatch(/hs-student/); // no photo: the hostel photo stands in
    const r = within(cards[1]).getByRole('link');
    expect(r).toHaveAttribute('href', '/marketplace/listing/r1');
    for (const text of ['2BHK flat for rent in Vadlamudi', '₹9,000', 'Apartment', 'Rooms available', 'Owner: Lakshmi']) expect(r).toHaveTextContent(text);
    expect(within(cards[2]).getByRole('link')).toHaveAttribute('href', '/hostels-rents');
  });

  it('nothing listed yet: says so and invites owners (no made-up places); errors offer a retry', async () => {
    let fail = true;
    mockApi({
      'GET /home': () => ok({ community: [] }),
      'GET /marketplace/housing': () => (fail ? { status: 500, body: { success: false, error: { code: 'INTERNAL_ERROR', message: 'x' } } } : ok({ items: [] })),
    });
    renderApp('/');
    const row = await region();
    const retry = await within(row).findByRole('button', { name: 'Try again - Hostels & Rentals' }, { timeout: 4000 });
    fail = false;
    await userEvent.setup().click(retry);
    expect(await within(row).findByText('No hostels or rentals listed yet.')).toBeInTheDocument();
    expect(within(row).queryByRole('list')).toBeNull();
    expect(within(row).getByRole('link', { name: 'List your place' })).toHaveAttribute('href', '/hostels-rents');
  });

  it('compact hostel ad page: who it is for, room type and availability under the title; details, facilities and the owner; no row of other ads', async () => {
    const cats = {
      categories: [
        {
          key: 'hostels',
          name: { en: 'Hostels & PG', te: null },
          icon: 'bed-double',
          legacy: false,
          separate: true,
          listingTypes: ['rent'],
          condition: false,
          attributes: ['hostelFor', 'sharing', 'food', 'facilities', 'availability', 'distanceKm'].map((key) => ({ key, type: key === 'facilities' ? 'multi' : 'enum', options: [], when: null })),
          required: [],
          subcategories: [{ key: 'student-hostels', name: { en: 'Student Hostels', te: null }, listingType: 'rent' }],
        },
      ],
      conditions: [],
      priceUnits: { rent: ['month'] },
      declarations: {},
      listingDays: 60,
      maxPhotos: 10,
    };
    const { calls } = mockApi({
      'GET /marketplace/listings/:id': () => ok({ ...hostel, description: 'Rooms with meals.', images: [], seller: { id: 'u9', name: 'Lakshmi' }, isMine: false }),
      'GET /marketplace/categories': () => ok(cats),
      'GET /favorites': () => ok([]),
    });
    renderApp('/marketplace/listing/h1');
    const title = await screen.findByRole('heading', { name: 'Sri Sai boys hostel near main gate', level: 1 });
    const summary = title.closest('section');
    for (const text of ['₹6,500 / month', 'For boys', 'Shared', 'Few beds left']) expect(summary).toHaveTextContent(text);
    expect(summary).not.toHaveTextContent('Monthly rent, not a sale price');
    const details = await screen.findByRole('region', { name: 'Details' });
    expect(details).toHaveTextContent('Food included');
    expect(within(details).getByRole('list', { name: 'Facilities & amenities' })).toHaveTextContent('Wi-FiLaundryHot waterCCTV');
    expect(screen.getByRole('region', { name: 'Posted by' })).toHaveTextContent('Lakshmi');
    expect(screen.queryByText('More from this seller')).toBeNull();
    expect(calls.some((c) => c.path === '/marketplace/listings' && c.query?.seller)).toBe(false);
  });
});
