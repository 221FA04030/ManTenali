import { describe, it, expect } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { storage, STORAGE_KEYS } from '../../lib/storage.js';
import { renderApp } from '../../test/render.jsx';
import { mockApi, ok, sampleUser, signedOut } from '../../test/mockApi.js';
import { reasonsFor } from '../reports/api.js';

const CATEGORIES = {
  categories: [
    {
      key: 'electronics',
      name: { en: 'Electronics', te: 'ఎలక్ట్రానిక్స్' },
      icon: 'smartphone',
      listingTypes: ['sale', 'rent'],
      condition: true,
      noConditionFor: [],
      attributes: [
        { key: 'brand', type: 'text', max: 60, when: null },
        { key: 'model', type: 'text', max: 60, when: null },
      ],
      required: [],
      requiredFor: {},
      minAgeMonths: {},
      declaration: null,
      declarationFor: null,
      subcategories: [{ key: 'mobile-phones', name: { en: 'Mobile Phones', te: 'మొబైల్ ఫోన్లు' } }],
    },
    {
      key: 'mobiles',
      name: { en: 'Mobiles', te: 'మొబైల్స్' },
      icon: 'smartphone',
      listingTypes: ['sale'],
      condition: true,
      noConditionFor: [],
      attributes: [{ key: 'brand', type: 'text', max: 60, when: null }],
      required: [],
      requiredFor: {},
      minAgeMonths: {},
      declaration: null,
      declarationFor: null,
      subcategories: [{ key: 'smartphones', name: { en: 'Smartphones', te: 'స్మార్ట్‌ఫోన్లు' } }],
    },
    {
      key: 'rooms',
      name: { en: 'Rooms & Rentals', te: 'రూమ్‌లు & అద్దెలు' },
      icon: 'bed',
      listingTypes: ['rent'],
      condition: false,
      noConditionFor: [],
      attributes: [
        { key: 'furnishing', type: 'enum', options: ['unfurnished', 'semi_furnished', 'furnished'], when: null },
        { key: 'deposit', type: 'int', min: 0, max: 100000000, when: { listingTypes: ['rent'] } },
      ],
      required: [],
      requiredFor: {},
      minAgeMonths: {},
      declaration: null,
      declarationFor: null,
      subcategories: [
        { key: 'pg-hostels', name: { en: 'PG / Hostels', te: 'పీజీ / హాస్టళ్లు' }, listingType: 'rent' },
        { key: 'shared-rooms', name: { en: 'Shared Rooms', te: 'షేర్డ్ రూమ్‌లు' }, listingType: 'rent' },
      ],
    },
    {
      key: 'properties',
      legacy: true,
      name: { en: 'Properties', te: 'ఆస్తులు' },
      icon: 'house',
      listingTypes: ['sale', 'rent'],
      condition: false,
      noConditionFor: [],
      attributes: [
        { key: 'bedrooms', type: 'int', min: 0, max: 20, when: { subcategories: ['houses-rent'] } },
        { key: 'deposit', type: 'int', min: 0, max: 100000000, when: { listingTypes: ['rent'] } },
        { key: 'landArea', type: 'number', min: 0.01, max: 100000, unit: 'cents', when: { subcategories: ['open-plots'] } },
      ],
      required: ['bedrooms', 'landArea'],
      requiredFor: {},
      minAgeMonths: {},
      declaration: null,
      declarationFor: null,
      subcategories: [
        { key: 'houses-rent', name: { en: 'Houses for Rent', te: 'అద్దెకు ఇళ్లు' }, listingType: 'rent' },
        { key: 'open-plots', name: { en: 'Open Plots', te: 'ఖాళీ స్థలాలు' }, listingType: 'sale' },
      ],
    },
  ],
  conditions: ['new', 'like_new', 'good', 'fair', 'for_parts'],
  priceUnits: { sale: ['total'], rent: ['month', 'day', 'hour'], service: ['visit', 'hour', 'day', 'job'] },
  declarations: {},
  listingDays: 60,
  maxPhotos: 10,
};

const phone = (over = {}) => ({
  id: '6a0000000000000000000001',
  title: 'Redmi Note 12',
  price: 8500,
  priceUnit: 'total',
  negotiable: true,
  listingType: 'sale',
  category: 'electronics',
  subcategory: 'mobile-phones',
  condition: 'good',
  image: null,
  location: { area: 'Hostels', city: 'Tenali' },
  featured: false,
  status: 'active',
  postedAt: new Date().toISOString(),
  ...over,
});
const house = phone({ id: '6a0000000000000000000002', title: 'PG room near campus', price: 4000, priceUnit: 'month', listingType: 'rent', category: 'rooms', subcategory: 'pg-hostels', condition: null, negotiable: false });
const homeData = (over = {}) => ({ featured: [], recommended: [], recommendedFrom: 'popular', recent: [phone(), house], nearby: [], area: null, ...over });

const base = (extra = {}) => ({
  'GET /marketplace/categories': () => ok(CATEGORIES),
  ...extra,
});

describe('Marketplace', () => {
  it('home: menu, brand, wishlist, Vignan University, search; the twelve student categories only; real ads with price and condition', async () => {
    mockApi(base({ 'GET /marketplace/home': () => ok(homeData({ recommended: [phone()] })) }));
    renderApp('/marketplace');
    expect(await screen.findByRole('button', { name: 'Open menu' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Wishlist' })).toHaveAttribute('href', '/marketplace/favourites');
    expect(screen.queryByRole('button', { name: /^Location:/ })).toBeNull(); // no location chooser (removed Dec 2026)
    expect(screen.getByRole('searchbox')).toHaveAttribute('placeholder', 'Search mobiles, books, furniture...');
    const cats = await screen.findByRole('list', { name: 'Categories' });
    expect(within(cats).getByRole('link', { name: /Mobiles/ })).toHaveAttribute('href', '/marketplace/category/mobiles');
    expect(within(cats).queryByRole('link', { name: /Properties/ })).toBeNull(); // older town category: existing ads only
    const rec = await screen.findByRole('list', { name: 'Recommended for you' });
    expect(within(rec).getByText('Redmi Note 12')).toBeInTheDocument();
    expect(screen.getByText('The most saved and viewed ads right now')).toBeInTheDocument();
    const fresh = screen.getByRole('list', { name: 'Fresh recommendations' });
    expect(within(fresh).getByText('₹4,000 / month')).toBeInTheDocument(); // rent is never shown as a sale price
    expect(within(fresh).getByText('Used')).toBeInTheDocument(); // 'good' condition
    expect(screen.queryByRole('heading', { name: 'Featured ads' })).toBeNull(); // no promotions, no banner
    expect(screen.getAllByRole('link', { name: /Post Ad/ })[0]).toHaveAttribute('href', '/marketplace/create');
  });

  it('home shows a featured strip only for real featured ads, and near-campus ads when no place is chosen', async () => {
    mockApi(base({ 'GET /marketplace/home': () => ok(homeData({ featured: [phone({ featured: true })], nearby: [house] })) }));
    renderApp('/marketplace');
    expect(await screen.findByRole('heading', { name: 'Featured ads' })).toBeInTheDocument();
    const near = await screen.findByRole('list', { name: 'Available near you' });
    expect(within(near).getByText('PG room near campus')).toBeInTheDocument();
  });

  it('ads opened on this device are never listed back (no Recently viewed), but their categories drive Recommended', async () => {
    const detail = { ...phone({ category: 'electronics', subcategory: 'mobile-phones', displayCategory: 'mobiles' }), description: 'One year old, with box.', images: [], attributes: {}, seller: { id: 'u9', name: 'Lakshmi' }, isMine: false };
    const { calls } = mockApi(
      base({
        'GET /marketplace/listings/:id': () => ok(detail),
        'GET /marketplace/listings': () => ok([], { page: 1, limit: 7, total: 0, totalPages: 0 }),
        'GET /marketplace/home': () => ok(homeData({ recommendedFrom: 'viewed', recommended: [phone()] })),
      }),
    );
    renderApp(`/marketplace/listing/${detail.id}`);
    expect(await screen.findByRole('heading', { name: 'Redmi Note 12' })).toBeInTheDocument();
    renderApp('/marketplace');
    await waitFor(() => expect(calls.filter((c) => c.path === '/marketplace/home').at(-1).query).toMatchObject({ categories: 'mobiles' }));
    expect(await screen.findByText('Based on ads you viewed on this device')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: /Recently viewed/ })).toBeNull();
    expect(screen.queryByRole('list', { name: /Recently viewed/ })).toBeNull();
  });

  it('a category page asks the server for that category and subcategory, with filters in the address', async () => {
    const { calls } = mockApi(base({ 'GET /marketplace/listings': () => ok([phone()], { page: 1, limit: 20, total: 1, totalPages: 1 }) }));
    renderApp('/marketplace/category/electronics?subcategory=mobile-phones&minPrice=5000');
    expect(await screen.findByText('Redmi Note 12')).toBeInTheDocument();
    const call = calls.find((c) => c.path === '/marketplace/listings');
    expect(call.query).toMatchObject({ category: 'electronics', subcategory: 'mobile-phones', minPrice: '5000', page: '1', limit: '20' });
    expect(screen.getByText('1 ad')).toBeInTheDocument();
  });

  it('no area filter: a saved area or an ?area= link does not narrow the ads, and Filters has no Area', async () => {
    storage.set(STORAGE_KEYS.AREA, 'Hostels');
    const { calls } = mockApi(base({ 'GET /marketplace/listings': () => ok([phone()], { page: 1, limit: 20, total: 1, totalPages: 1 }) }));
    const first = renderApp('/marketplace/category/electronics');
    expect(await screen.findByText('Redmi Note 12')).toBeInTheDocument();
    const last = () => calls.filter((c) => c.path === '/marketplace/listings').at(-1)?.query;
    expect(last()).toMatchObject({ category: 'electronics' });
    expect(last().area).toBeUndefined();
    expect(screen.queryByText(/Hostels, Vignan/)).toBeNull();
    await userEvent.setup().click(screen.getByRole('button', { name: /^Filters/ }));
    expect(screen.queryByLabelText('Area')).toBeNull();
    first.unmount();

    calls.length = 0;
    renderApp('/marketplace/browse?area=On%20campus');
    await waitFor(() => expect(last()).toBeDefined());
    expect(last().area).toBeUndefined();
  });

  it('quick chips sort by price and filter New, Used and Negotiable on the server', async () => {
    const { calls } = mockApi(base({ 'GET /marketplace/listings': () => ok([phone()], { page: 1, limit: 20, total: 1, totalPages: 1 }) }));
    renderApp('/marketplace/category/mobiles');
    const quick = await screen.findByRole('group', { name: 'Sort and quick filters' });
    const last = () => calls.filter((c) => c.path === '/marketplace/listings').at(-1).query;
    const user = userEvent.setup();
    await user.click(within(quick).getByRole('button', { name: 'Price: low to high' }));
    await waitFor(() => expect(last()).toMatchObject({ category: 'mobiles', sort: 'price_asc' }));
    await user.click(within(quick).getByRole('button', { name: 'Used' }));
    await waitFor(() => expect(last()).toMatchObject({ condition: 'used' }));
    await user.click(within(quick).getByRole('button', { name: 'Negotiable' }));
    await waitFor(() => expect(last()).toMatchObject({ negotiable: 'true', condition: 'used', sort: 'price_asc' }));
    await user.click(within(quick).getByRole('button', { name: 'Used' }));
    await waitFor(() => expect(last().condition).toBeUndefined());
    // Subcategory chips: only current ones.
    expect(screen.getByRole('group', { name: 'Subcategories' })).toHaveTextContent('Smartphones');
  });

  it('on All ads the type pills filter by type and show which one is selected', async () => {
    const { calls } = mockApi(base({ 'GET /marketplace/listings': () => ok([phone()], { page: 1, limit: 20, total: 1, totalPages: 1 }) }));
    renderApp('/marketplace/browse?listingType=sale');
    const types = await screen.findByRole('group', { name: 'Ad type' });
    expect(within(types).getByRole('button', { name: 'For Sale' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(types).getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'false');
    const last = () => calls.filter((c) => c.path === '/marketplace/listings').at(-1).query;
    await waitFor(() => expect(last()).toMatchObject({ listingType: 'sale' }));
    const user = userEvent.setup();
    await user.click(within(types).getByRole('button', { name: 'For Rent' }));
    await waitFor(() => expect(last()).toMatchObject({ listingType: 'rent' }));
    expect(within(types).getByRole('button', { name: 'For Rent' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(within(types).getByRole('button', { name: 'All' }));
    await waitFor(() => expect(last().listingType).toBeUndefined());
  });

  it('with no place chosen, ads from the whole campus are listed', async () => {
    const { calls } = mockApi(base({ 'GET /marketplace/listings': () => ok([phone()], { page: 1, limit: 20, total: 1, totalPages: 1 }) }));
    renderApp('/marketplace/browse');
    expect(await screen.findByText('Redmi Note 12')).toBeInTheDocument();
    expect(calls.find((c) => c.path === '/marketplace/listings').query.area).toBeUndefined();
  });

  it('details: chat and offers go to the seller only after a signed-in person asks; seller since, other ads, and My enquiries', async () => {
    const detail = {
      ...phone(),
      description: 'One year old, with box.',
      images: [],
      attributes: { brand: 'Redmi' },
      seller: { id: '6a00000000000000000000aa', name: 'Lakshmi', memberSince: '2025-07-01T00:00:00.000Z' },
      hasWhatsapp: true,
      isMine: false,
    };
    const user = userEvent.setup();
    const { calls } = mockApi(
      base({
        'GET /auth/me': () => ok(sampleUser()),
        'GET /favorites': () => ok([]),
        'GET /marketplace/listings/:id': () => ok(detail),
        'GET /marketplace/listings': () => ok([phone(), phone({ id: '6a0000000000000000000009', title: 'Casio fx-991ES calculator', price: 600 })], { page: 1, limit: 7, total: 2, totalPages: 1 }),
        'POST /marketplace/listings/:id/contact': () => ok({ phone: '+91 98765 43210', whatsapp: '9876543210' }),
        'GET /marketplace/mine': () => ok([]),
      }),
    );
    renderApp(`/marketplace/listing/${detail.id}`);
    expect(await screen.findByRole('heading', { name: 'Redmi Note 12' })).toBeInTheDocument();
    expect(screen.getByText('Lakshmi')).toBeInTheDocument();
    expect(screen.getByText('Member since Jul 2025')).toBeInTheDocument();
    expect(screen.getByText(/does not verify students yet/)).toBeInTheDocument(); // no fake verified badge
    const more = await screen.findByRole('list', { name: 'More from this seller' });
    expect(within(more).getByText('Casio fx-991ES calculator')).toBeInTheDocument();
    expect(within(more).queryByText('Redmi Note 12')).toBeNull(); // not the ad itself
    expect(calls.find((c) => c.path === '/marketplace/listings').query).toMatchObject({ seller: detail.seller.id });
    expect(screen.queryByText(/98765/)).toBeNull();

    await user.click(screen.getByRole('button', { name: /Chat with seller/ }));
    const chat = await screen.findByRole('link', { name: /Chat on WhatsApp/ });
    expect(chat.getAttribute('href')).toMatch(/^https:\/\/wa\.me\/919876543210\?text=Hi%2C%20is%20%22Redmi%20Note%2012%22/);
    expect(screen.getByRole('link', { name: /Call \+91 98765 43210/ })).toHaveAttribute('href', 'tel:+919876543210');

    await user.click(screen.getByRole('button', { name: /Make an offer/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Make an offer' });
    await user.type(within(dialog).getByLabelText(/Your offer/), '7500');
    const send = within(dialog).getByRole('link', { name: /Send offer on WhatsApp/ });
    expect(decodeURIComponent(send.getAttribute('href'))).toContain('offer ₹7,500 for "Redmi Note 12"');
    await user.click(send);
    expect(calls.filter((c) => c.path.endsWith('/contact'))).toHaveLength(1); // asked once

    renderApp('/marketplace/my-listings?tab=enquiries');
    expect(await screen.findByText('You offered ₹7,500', { exact: false })).toBeInTheDocument();
    expect(screen.getByText('Kept on this device only.')).toBeInTheDocument();
  });

  it('signed-out visitors get the login screen, not the ad or its contact', async () => {
    const detail = { ...phone(), description: 'One year old, with box.', images: [], attributes: {}, seller: { id: 'u9', name: 'Lakshmi' }, isMine: false };
    const { calls } = mockApi(base({ 'GET /auth/me': signedOut, 'GET /marketplace/listings/:id': () => ok(detail) }));
    renderApp(`/marketplace/listing/${detail.id}`);
    expect(await screen.findByText("Log in to see what's happening at Vignan.")).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Chat with seller/ })).toBeNull();
    expect(calls.filter((c) => c.path.endsWith('/contact'))).toHaveLength(0);
  });

  it('posting in five steps: category (subcategory fixes rent), photos, details, seller info, preview; saved through the API', async () => {
    const user = userEvent.setup();
    const { calls } = mockApi(
      base({
        'GET /auth/me': () => ok(sampleUser()),
        'POST /marketplace/listings': ({ body }) => ({ status: 201, body: ok({ ...house, ...body, id: 'new1', status: 'pending', submissionStatus: 'UNDER_REVIEW' }) }),
        // The confirmation screen reads the saved submission back from the server.
        'GET /marketplace/submissions/new1': () =>
          ok({ id: 'new1', title: 'PG room for two near the campus', category: 'house', status: 'UNDER_REVIEW', approved: false, published: false, adminFeedback: null, image: null }),
        'GET /marketplace/mine': () => ok([]),
        'GET /favorites': () => ok([]),
      }),
    );
    renderApp('/marketplace/create');
    expect(await screen.findByText('Step 1 of 5')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Properties/ })).toBeNull(); // older categories are not offered
    await user.click(screen.getByRole('button', { name: /Rooms & Rentals/ }));
    expect(screen.queryByRole('button', { name: 'Next' })).toBeNull(); // choose a subcategory first
    await user.click(await screen.findByRole('button', { name: 'PG / Hostels' }));
    await user.click(screen.getByRole('button', { name: 'Next' }));

    expect(await screen.findByRole('heading', { name: 'Add photos' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Next' }));

    expect(await screen.findByRole('heading', { name: 'Describe it' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Next' })); // empty details
    expect(await screen.findByText('Write a title of at least 5 characters.')).toBeInTheDocument();
    await user.type(screen.getByLabelText(/^Title/), 'PG room for two near the campus');
    await user.type(screen.getByLabelText(/^Description/), 'Shared room with Wi-Fi and meals, five minutes away.');
    await user.type(screen.getByLabelText(/^Rent/), '4000');
    await user.type(screen.getByLabelText(/^Deposit/), '5000');
    await user.click(screen.getByRole('button', { name: 'Next' }));

    expect(await screen.findByRole('heading', { name: 'Your details' })).toBeInTheDocument();
    expect(screen.getByText('Posting as')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText('Enter a 10-digit phone number.')).toBeInTheDocument();
    await user.type(screen.getByLabelText(/^Area or village/), 'Near campus');
    await user.type(screen.getByLabelText(/^Phone number/), '9876543210');
    await user.click(screen.getByRole('button', { name: 'Next' }));

    expect((await screen.findAllByText('₹4,000 / month')).length).toBeGreaterThan(0); // preview
    await user.click(screen.getByRole('button', { name: 'Submit for review' }));
    await waitFor(() => expect(calls.some((c) => c.method === 'POST' && c.path === '/marketplace/listings')).toBe(true));
    const sent = calls.find((c) => c.method === 'POST' && c.path === '/marketplace/listings').body;
    expect(sent).toMatchObject({
      category: 'rooms',
      subcategory: 'pg-hostels',
      listingType: 'rent',
      priceUnit: 'month',
      price: 4000,
      condition: null,
      attributes: { deposit: 5000 },
      location: { area: 'Near campus' },
      contact: { phone: '9876543210' },
      submit: true,
    });
    // Saved by the server: the confirmation screen with its real status, not a toast.
    expect(await screen.findByRole('heading', { name: 'Submission Successful!' })).toBeInTheDocument();
    expect(screen.getByText('Waiting for Admin Approval')).toBeInTheDocument();
    expect(screen.getAllByText('Under review').length).toBeGreaterThan(0);
    expect(screen.getByRole('link', { name: /View My Submission/ })).toHaveAttribute('href', '/profile/submissions/new1');
    expect(screen.getByRole('link', { name: /Back to Home/ })).toHaveAttribute('href', '/');
    expect(calls.filter((c) => c.method === 'POST' && c.path === '/marketplace/listings')).toHaveLength(1);
  });

  it('my ads: grouped by status with the review note; marking sold calls the server', async () => {
    const user = userEvent.setup();
    const live = { ...phone(), stats: { views: 12, favourites: 2, contacts: 1 }, expiresAt: new Date(Date.now() + 30 * 86_400_000).toISOString() };
    const rejected = { ...phone({ id: '6a0000000000000000000003', title: 'Old laptop', status: 'rejected' }), rejectionReason: 'Add a real photo.' };
    const { calls } = mockApi(
      base({
        'GET /auth/me': () => ok(sampleUser()),
        'GET /favorites': () => ok([]),
        'GET /marketplace/mine': () => ok([live, rejected]),
        'PATCH /marketplace/listings/:id/status': () => ok({ ...live, status: 'sold' }),
      }),
    );
    renderApp('/marketplace/my-listings');
    expect(await screen.findByText('12 views')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Mark as sold/ }));
    await waitFor(() => expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ status: 'sold' }));
    await user.click(screen.getByRole('button', { name: /^Rejected/ }));
    expect(await screen.findByText('Add a real photo.')).toBeInTheDocument();
    const tabs = screen.getByRole('group', { name: 'My ads' });
    expect(within(tabs).getByRole('button', { name: /Saved/ })).toBeInTheDocument();
  });

  it('My ads has no Recently viewed tab; an old ?tab=viewed link opens the live ads', async () => {
    mockApi(base({ 'GET /auth/me': () => ok(sampleUser()), 'GET /favorites': () => ok([]), 'GET /marketplace/mine': () => ok([]) }));
    renderApp('/marketplace/my-listings?tab=viewed');
    const tabs = await screen.findByRole('group', { name: 'My ads' });
    expect(within(tabs).queryByRole('button', { name: /viewed/i })).toBeNull();
    expect(within(tabs).getAllByRole('button')[0]).toHaveAttribute('aria-pressed', 'true'); // the first tab (live ads)
  });

  it('ads have their own report reasons', () => {
    expect(reasonsFor('listing')).toEqual(['fraud', 'wrong_info', 'duplicate', 'offensive', 'suspicious_seller', 'prohibited', 'other']);
  });
});

describe('Marketplace admin', () => {
  const admin = () => ok(sampleUser({ id: 'me', role: 'admin', name: 'Admin Me' }));
  const listed = (items) => ok(items, { page: 1, limit: 20, total: items.length, totalPages: 1 });

  it('the Hostels & Rentals view asks for those categories; Edit opens the admin form; Delete asks first, then deletes permanently', async () => {
    const ad = phone({ status: 'active', seller: { name: 'Ravi', email: 'r@example.com' }, contact: { phone: '9876543210' } });
    const { calls } = mockApi(
      base({
        'GET /auth/me': admin,
        'GET /admin/marketplace': () => listed([ad]),
        'GET /admin/marketplace/counts': () => ok({ pending: 0, active: 1, suspended: 0, rejected: 0 }),
        'DELETE /admin/moderation/listing/6a0000000000000000000001': () => ok({ deleted: true }),
      }),
    );
    renderApp('/admin/marketplace?view=housing');
    expect(await screen.findByText('Redmi Note 12')).toBeInTheDocument();
    expect(calls.filter((c) => c.path === '/admin/marketplace').at(-1).query).toMatchObject({ status: 'active', category: 'hostels,rooms' });
    expect(screen.getByRole('link', { name: 'Edit: Redmi Note 12' })).toHaveAttribute('href', '/admin/marketplace/6a0000000000000000000001/edit');

    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Delete: Redmi Note 12' }));
    const dialog = await screen.findByRole('dialog', { name: 'Delete "Redmi Note 12" permanently?' });
    expect(calls.some((c) => c.method === 'DELETE')).toBe(false);
    await user.click(within(dialog).getByRole('button', { name: 'Delete permanently' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'DELETE')?.body).toEqual({ confirm: true }));
  });

  it('an admin edit saves through the admin API without sending the ad for review', async () => {
    const ad = phone({ status: 'active', description: 'Used for one year, no scratches, with box and charger.', images: [{ url: 'https://res.cloudinary.com/demo/image/upload/v1/manatenali/listings/a.jpg', publicId: 'manatenali/listings/a' }], location: { area: 'Hostels' }, contact: { phone: '9876543210' }, declaration: false, isMine: false });
    const { calls } = mockApi(
      base({
        'GET /auth/me': admin,
        'GET /marketplace/listings/6a0000000000000000000001': () => ok(ad),
        'PATCH /admin/marketplace/6a0000000000000000000001': (req) => ok({ ...ad, ...req.body }),
      }),
    );
    renderApp('/admin/marketplace/6a0000000000000000000001/edit');
    const user = userEvent.setup();
    for (let i = 0; i < 6 && !screen.queryByRole('button', { name: 'Save changes' }); i += 1) {
      await user.click(await screen.findByRole('button', { name: /^(Next|Continue|Preview)/ }));
    }
    await user.click(await screen.findByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'PATCH')?.path).toBe('/admin/marketplace/6a0000000000000000000001'));
    expect(calls.find((c) => c.method === 'PATCH').body.submit).toBeUndefined();
    expect(calls.some((c) => c.method === 'PATCH' && c.path.startsWith('/marketplace/'))).toBe(false);
  });
});
