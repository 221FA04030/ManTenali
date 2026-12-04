import { describe, it, expect } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { storage, STORAGE_KEYS } from '../../lib/storage.js';
import { renderApp } from '../../test/render.jsx';
import { mockApi, ok, sampleUser } from '../../test/mockApi.js';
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
      key: 'properties',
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
  location: { area: 'Kothapeta', city: 'Tenali' },
  featured: false,
  status: 'active',
  postedAt: new Date().toISOString(),
  ...over,
});
const house = phone({ id: '6a0000000000000000000002', title: '2BHK house', price: 9000, priceUnit: 'month', listingType: 'rent', category: 'properties', subcategory: 'houses-rent', condition: null });

const base = (extra = {}) => ({
  'GET /marketplace/categories': () => ok(CATEGORIES),
  ...extra,
});

describe('Marketplace', () => {
  it('home shows search, categories, recent ads with price, place and a Post Ad button', async () => {
    mockApi(base({ 'GET /marketplace/home': () => ok({ featured: [], recent: [phone(), house], nearby: [], area: null }) }));
    renderApp('/marketplace');
    expect(await screen.findByRole('heading', { name: 'Marketplace', level: 1 })).toBeInTheDocument();
    expect(screen.getByRole('search')).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: /Electronics/ })).toHaveAttribute('href', '/marketplace/category/electronics');
    expect(await screen.findByText('Redmi Note 12')).toBeInTheDocument();
    expect(screen.getByText('₹9,000 / month')).toBeInTheDocument(); // rent is never shown as a sale price
    expect(screen.getAllByRole('link', { name: /Post Ad/ })[0]).toHaveAttribute('href', '/marketplace/create');
  });

  it('a category page asks the server for that category and subcategory, with filters in the address', async () => {
    const { calls } = mockApi(base({ 'GET /marketplace/listings': () => ok([phone()], { page: 1, limit: 20, total: 1, totalPages: 1 }) }));
    renderApp('/marketplace/category/electronics?subcategory=mobile-phones&minPrice=5000');
    expect(await screen.findByText('Redmi Note 12')).toBeInTheDocument();
    const call = calls.find((c) => c.path === '/marketplace/listings');
    expect(call.query).toMatchObject({ category: 'electronics', subcategory: 'mobile-phones', minPrice: '5000', page: '1', limit: '20' });
    expect(screen.getByText('1 ad')).toBeInTheDocument();
  });

  it('the place chosen in the app filters the ads (header, request, filter count); changing it in Filters changes it app-wide', async () => {
    storage.set(STORAGE_KEYS.AREA, 'Kothapeta');
    const { calls } = mockApi(base({ 'GET /marketplace/listings': () => ok([phone()], { page: 1, limit: 20, total: 1, totalPages: 1 }) }));
    renderApp('/marketplace/category/electronics');
    expect(await screen.findByText('Redmi Note 12')).toBeInTheDocument();
    expect(calls.filter((c) => c.path === '/marketplace/listings').at(-1).query).toMatchObject({ category: 'electronics', area: 'Kothapeta' });
    expect(screen.getByText(/Kothapeta, Tenali/)).toBeInTheDocument();

    // A shared link's ?area= wins over the chosen place.
    calls.length = 0;
    renderApp('/marketplace/browse?area=Bose%20Road');
    await waitFor(() => expect(calls.filter((c) => c.path === '/marketplace/listings').at(-1)?.query).toMatchObject({ area: 'Bose Road' }));
  });

  it('home type pills link to the right lists', async () => {
    mockApi(base({ 'GET /marketplace/home': () => ok({ featured: [], recent: [phone()], nearby: [], area: null }) }));
    renderApp('/marketplace');
    const row = await screen.findByRole('group', { name: 'Ad type' });
    expect(within(row).getAllByRole('link').map((l) => [l.textContent, l.getAttribute('href')])).toEqual([
      ['All', '/marketplace/browse'],
      ['For Sale', '/marketplace/browse?listingType=sale'],
      ['For Rent', '/marketplace/browse?listingType=rent'],
      ['Services', '/marketplace/category/services'],
    ]);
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

  it('with no place chosen, ads from all of Tenali are listed', async () => {
    const { calls } = mockApi(base({ 'GET /marketplace/listings': () => ok([phone()], { page: 1, limit: 20, total: 1, totalPages: 1 }) }));
    renderApp('/marketplace/browse');
    expect(await screen.findByText('Redmi Note 12')).toBeInTheDocument();
    expect(calls.find((c) => c.path === '/marketplace/listings').query.area).toBeUndefined();
  });

  it('details hide the phone; visitors are sent to log in, signed-in people get Call and WhatsApp', async () => {
    const detail = { ...phone(), description: 'One year old, with box.', images: [], attributes: { brand: 'Redmi' }, seller: { id: 'u9', name: 'Lakshmi' }, hasWhatsapp: true, isMine: false };
    const user = userEvent.setup();
    const { calls } = mockApi(
      base({
        'GET /auth/me': () => ok(sampleUser()),
        'GET /favorites': () => ok([]),
        'GET /marketplace/listings/:id': () => ok(detail),
        'POST /marketplace/listings/:id/contact': () => ok({ phone: '+91 98765 43210', whatsapp: '9876543210' }),
      }),
    );
    renderApp(`/marketplace/listing/${detail.id}`);
    expect(await screen.findByRole('heading', { name: 'Redmi Note 12' })).toBeInTheDocument();
    expect(screen.getByText('Lakshmi')).toBeInTheDocument();
    expect(screen.queryByText(/98765/)).toBeNull();
    await user.click(await screen.findByRole('button', { name: /Show phone number/ }));
    expect(await screen.findByRole('link', { name: /Call \+91 98765 43210/ })).toHaveAttribute('href', 'tel:+919876543210');
    expect(screen.getByRole('link', { name: /WhatsApp/ })).toBeInTheDocument();
    expect(calls.filter((c) => c.path.endsWith('/contact'))).toHaveLength(1);
  });

  it('posting a rental: subcategory fixes the type, required details are checked, and rent is sent per month', async () => {
    const user = userEvent.setup();
    const { calls } = mockApi(
      base({
        'GET /auth/me': () => ok(sampleUser()),
        'POST /marketplace/listings': ({ body }) => ({ status: 201, body: ok({ ...house, ...body, id: 'new1', status: 'pending' }) }),
        'GET /marketplace/mine': () => ok([]),
        'GET /favorites': () => ok([]),
      }),
    );
    renderApp('/marketplace/create');
    await user.click(await screen.findByRole('button', { name: /Properties/ }));
    await user.click(await screen.findByRole('button', { name: /Houses for Rent/ }));
    // Sale/rent is fixed by the subcategory, so it goes straight to photos.
    expect(await screen.findByRole('heading', { name: 'Add photos' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Next' }));

    await user.click(await screen.findByRole('button', { name: 'Next' })); // empty details
    expect(await screen.findByText('Write a title of at least 5 characters.')).toBeInTheDocument();
    expect(screen.getAllByText('Required for this category.').length).toBeGreaterThan(0);

    await user.type(screen.getByLabelText(/^Title/), '2BHK house for rent');
    await user.type(screen.getByLabelText(/^Description/), 'Ground floor house with water and parking.');
    await user.type(screen.getByLabelText(/^Rent/), '9000');
    await user.type(screen.getByLabelText(/^Bedrooms/), '2');
    await user.type(screen.getByLabelText(/^Deposit/), '30000');
    await user.type(screen.getByLabelText(/^Area or village/), 'Bose Road');
    await user.type(screen.getByLabelText(/^Phone number/), '9876543210');
    await user.click(screen.getByRole('button', { name: 'Next' }));

    expect((await screen.findAllByText('₹9,000 / month')).length).toBeGreaterThan(0); // preview
    await user.click(screen.getByRole('button', { name: 'Submit for review' }));
    await waitFor(() => expect(calls.some((c) => c.method === 'POST' && c.path === '/marketplace/listings')).toBe(true));
    const sent = calls.find((c) => c.method === 'POST' && c.path === '/marketplace/listings').body;
    expect(sent).toMatchObject({
      category: 'properties',
      subcategory: 'houses-rent',
      listingType: 'rent',
      priceUnit: 'month',
      price: 9000,
      condition: null,
      attributes: { bedrooms: 2, deposit: 30000 },
      location: { area: 'Bose Road' },
      contact: { phone: '9876543210' },
      submit: true,
    });
    expect(sent.attributes.landArea).toBeUndefined(); // not for houses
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

  it('ads have their own report reasons', () => {
    expect(reasonsFor('listing')).toEqual(['fraud', 'wrong_info', 'duplicate', 'offensive', 'suspicious_seller', 'prohibited', 'other']);
  });
});
