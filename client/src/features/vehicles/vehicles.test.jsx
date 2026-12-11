import { describe, it, expect } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderApp } from '../../test/render.jsx';
import { mockApi, ok } from '../../test/mockApi.js';

const page = (items, meta = {}) => ok(items, { page: 1, limit: 20, total: items.length, totalPages: 1, ...meta });
const ad = (o = {}) => ({
  id: 'v1',
  title: 'Activa 6G for rent, daily or weekly',
  price: 400,
  priceUnit: 'day',
  negotiable: true,
  listingType: 'rent',
  category: 'vehicles',
  subcategory: 'scooters',
  displayCategory: 'vehicles',
  condition: 'good',
  image: null,
  location: { area: 'Vadlamudi', city: 'Guntur' },
  featured: false,
  status: 'active',
  postedAt: '2026-12-01T00:00:00.000Z',
  ...o,
});
/** The categories as the server sends them, with Bikes & Cars (sale and rent) and one other category. */
const CATEGORIES_WITH_VEHICLES = {
  categories: [
    {
      key: 'vehicles', name: { en: 'Bikes & Cars', te: 'బైకులు & కార్లు' }, icon: 'car', listingTypes: ['sale', 'rent'], condition: true, noConditionFor: [],
      attributes: [
        { key: 'brand', type: 'text', max: 60, when: null },
        { key: 'year', type: 'int', min: 1950, max: 2027, when: null },
        { key: 'rentalAvailability', type: 'enum', options: ['available', 'weekends', 'on_request', 'booked'], when: { listingTypes: ['rent'] } },
      ],
      required: ['brand', 'year', 'rentalAvailability'], requiredFor: {}, priceUnits: { rent: ['day', 'hour'] }, minAgeMonths: {}, declaration: null, declarationFor: null,
      subcategories: [
        { key: 'motorcycles', name: { en: 'Motorcycles', te: 'మోటార్ సైకిళ్లు' } },
        { key: 'scooters', name: { en: 'Scooters', te: 'స్కూటర్లు' } },
        { key: 'cars', name: { en: 'Cars', te: 'కార్లు' } },
      ],
    },
  ],
  conditions: ['new', 'like_new', 'good', 'fair', 'for_parts'],
  priceUnits: { sale: ['total'], rent: ['month', 'day', 'hour'], service: ['visit'] },
  listingDays: 60,
  maxPhotos: 10,
};
const listCalls = (calls) => calls.filter((c) => c.path === '/marketplace/listings').map((c) => c.query);

describe('Rentals (Bikes and Cars)', () => {
  it('Rentals offers two categories, Bikes and Cars, each with its own list and its own post form', async () => {
    mockApi({ 'GET /marketplace/listings': () => page([]) });
    const { router } = renderApp('/vehicle-rentals');
    expect(await screen.findByRole('heading', { name: 'Rentals', level: 1 })).toBeInTheDocument();
    const bikes = screen.getByRole('region', { name: 'Bikes' });
    const cars = screen.getByRole('region', { name: 'Cars' });
    expect(within(bikes).getByRole('link', { name: /^Bikes/ })).toHaveAttribute('href', '/bike-rentals');
    expect(within(bikes).getByRole('link', { name: 'Scooters' })).toHaveAttribute('href', '/bike-rentals?type=scooters');
    expect(within(cars).getByRole('link', { name: /^Cars/ })).toHaveAttribute('href', '/car-rentals');
    expect(within(bikes).getByRole('link', { name: 'Post a Bike' })).toHaveAttribute('href', '/marketplace/create?category=vehicles&type=rent&subcategory=motorcycles');
    expect(within(cars).getByRole('link', { name: 'Post a Car' })).toHaveAttribute('href', '/marketplace/create?category=vehicles&type=rent&subcategory=cars');
    // Real photographs (the app's own vehicle photos), not icons or placeholders.
    expect(bikes.querySelector('img')?.getAttribute('src')).toMatch(/mk-bikes/);
    expect(cars.querySelector('img')?.getAttribute('src')).toMatch(/mk-cars/);
    await userEvent.setup().click(within(cars).getByRole('link', { name: 'Browse cars' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/car-rentals'));
    expect(await screen.findByRole('heading', { name: 'Car Rentals', level: 1 })).toBeInTheDocument();
  });

  it('Bike Rentals lists motorcycle and scooter rent ads together; a type chip narrows it', async () => {
    const { calls } = mockApi({
      'GET /marketplace/listings': ({ query }) =>
        query.subcategory === 'scooters'
          ? page([ad()])
          : page([ad({ id: 'v2', title: 'Royal Enfield Classic 350 on rent', subcategory: 'motorcycles', price: 900, postedAt: '2026-12-02T00:00:00.000Z' })]),
    });
    renderApp('/bike-rentals');
    expect(await screen.findByRole('heading', { name: 'Bike Rentals', level: 1 })).toBeInTheDocument();
    const list = await screen.findByRole('list', { name: 'Bike Rentals' });
    // Both kinds, newest first; each card opens its ad and has the shared Call button.
    expect(within(list).getAllByRole('link', { name: /on rent|for rent/ }).map((a) => a.getAttribute('href'))).toEqual(['/marketplace/listing/v2', '/marketplace/listing/v1']);
    expect(within(list).getAllByRole('button', { name: /^Call - / })).toHaveLength(2);
    expect(screen.getByText('2 bikes')).toBeInTheDocument();
    expect(listCalls(calls)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ category: 'vehicles', listingType: 'rent', subcategory: 'motorcycles' }),
        expect.objectContaining({ category: 'vehicles', listingType: 'rent', subcategory: 'scooters' }),
      ]),
    );
    expect(listCalls(calls).every((q) => q.subcategory !== 'cars')).toBe(true);

    const user = userEvent.setup();
    await user.click(within(screen.getByRole('group', { name: 'Bike types' })).getByRole('button', { name: 'Scooters' }));
    await waitFor(() => expect(within(screen.getByRole('list', { name: 'Bike Rentals' })).getAllByRole('article')).toHaveLength(1));
    expect(screen.getByText('1 bike')).toBeInTheDocument();
    // Switch to Car Rentals from the round photos.
    expect(within(screen.getByRole('navigation', { name: 'Rentals' })).getByRole('link', { name: 'Car Rentals' })).toHaveAttribute('href', '/car-rentals');
  });

  it('Car Rentals asks only for cars for rent, and shows a calm empty state with how to post one', async () => {
    const { calls } = mockApi({ 'GET /marketplace/listings': () => page([]) });
    renderApp('/car-rentals');
    expect(await screen.findByText('No cars for rent yet.')).toBeInTheDocument();
    expect(listCalls(calls).at(-1)).toMatchObject({ category: 'vehicles', listingType: 'rent', subcategory: 'cars' });
    expect(screen.queryByRole('group', { name: 'Bike types' })).toBeNull();
    expect(screen.getByRole('link', { name: /^Post a Car/ })).toHaveAttribute('href', '/marketplace/create?category=vehicles&type=rent&subcategory=cars');
  });

  it('Post a Car: its own form (Rentals › Cars, rent only, no category change); asks availability (not km); priced per day; sent for review', async () => {
    const VEHICLES = {
      key: 'vehicles', name: { en: 'Bikes & Cars', te: 'బైకులు & కార్లు' }, icon: 'car', listingTypes: ['sale', 'rent'], condition: true, noConditionFor: [],
      attributes: [
        { key: 'brand', type: 'text', max: 60, when: null },
        { key: 'model', type: 'text', max: 60, when: null },
        { key: 'year', type: 'int', min: 1950, max: 2027, when: null },
        { key: 'kmDriven', type: 'int', min: 0, max: 3000000, when: { subcategories: ['motorcycles', 'scooters', 'cars'], listingTypes: ['sale'] } },
        { key: 'fuel', type: 'enum', options: ['petrol', 'diesel', 'electric'], when: { subcategories: ['motorcycles', 'scooters', 'cars'] } },
        { key: 'rentalAvailability', type: 'enum', options: ['available', 'weekends', 'on_request', 'booked'], when: { listingTypes: ['rent'] } },
      ],
      required: ['brand', 'year', 'kmDriven', 'fuel', 'rentalAvailability'], requiredFor: {}, priceUnits: { rent: ['day', 'hour'] }, minAgeMonths: {}, declaration: null, declarationFor: null,
      subcategories: [
        { key: 'motorcycles', name: { en: 'Motorcycles', te: 'మోటార్ సైకిళ్లు' } },
        { key: 'scooters', name: { en: 'Scooters', te: 'స్కూటర్లు' } },
        { key: 'cars', name: { en: 'Cars', te: 'కార్లు' } },
      ],
    };
    const { calls } = mockApi({
      'GET /auth/me': () => ok({ id: 'u1', name: 'Ravi Kumar', email: 'r@example.com', role: 'user', avatarUrl: null, language: 'en', status: 'active', permissions: [] }),
      'GET /marketplace/listings': () => page([]),
      'GET /marketplace/categories': () => ok({ categories: [VEHICLES], conditions: ['new', 'like_new', 'good', 'fair', 'for_parts'], priceUnits: { sale: ['total'], rent: ['month', 'day', 'hour'], service: ['visit'] }, listingDays: 60, maxPhotos: 10 }),
      'POST /marketplace/listings': ({ body }) => ({ status: 201, body: ok({ ...ad(), ...body, id: 'new1', status: 'pending' }) }),
      'GET /marketplace/mine': () => ok([]),
      'GET /favorites': () => ok([]),
    });
    const { router } = renderApp('/car-rentals');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('link', { name: /^Post a Car/ }));
    expect(await screen.findByText('Step 1 of 5')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Post a Car' })).toBeInTheDocument();
    expect(screen.getByText('Rentals › Cars')).toBeInTheDocument();
    // Cars only, for rent only: no other vehicle type, no "Sell", no way to switch to another category.
    expect(screen.queryByRole('button', { name: /^(Motorcycles|Scooters)$/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Sell/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Change' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Next' }));
    await screen.findByRole('heading', { name: 'Add photos' });
    await user.click(screen.getByRole('button', { name: 'Next' }));

    await screen.findByRole('heading', { name: 'Describe it' });
    expect(screen.queryByLabelText(/^Km driven/)).toBeNull(); // only asked when selling
    const unit = screen.getByLabelText(/^per/i);
    expect(unit).toHaveValue('day');
    expect([...unit.querySelectorAll('option')].map((o) => o.value)).toEqual(['day', 'hour']);
    await user.type(screen.getByLabelText(/^Title/), 'Swift Dzire for rent, self drive');
    await user.type(screen.getByLabelText(/^Description/), 'Clean AC car, full tank on pickup. Licence and ID needed.');
    await user.type(screen.getByLabelText(/^Rent/), '1500');
    await user.type(screen.getByLabelText(/^Brand/), 'Maruti');
    await user.type(screen.getByLabelText(/^Model/), 'Swift Dzire');
    await user.type(screen.getByLabelText(/^Year/), '2021');
    await user.selectOptions(screen.getByLabelText(/^Fuel/), 'diesel');
    await user.selectOptions(screen.getByLabelText(/^Availability/), 'weekends');
    await user.click(screen.getByRole('button', { name: 'Good' }));
    await user.click(screen.getByRole('button', { name: 'Next' }));

    await screen.findByRole('heading', { name: 'Your details' });
    await user.type(screen.getByLabelText(/^Area or village/), 'Vadlamudi');
    await user.type(screen.getByLabelText(/^Phone number/), '9876543210');
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect((await screen.findAllByText('₹1,500 / day')).length).toBeGreaterThan(0);
    await user.click(screen.getByRole('button', { name: 'Submit for review' }));

    await waitFor(() => expect(calls.find((c) => c.method === 'POST')?.body).toMatchObject({
      category: 'vehicles', subcategory: 'cars', listingType: 'rent', price: 1500, priceUnit: 'day', submit: true,
      attributes: { brand: 'Maruti', model: 'Swift Dzire', year: 2021, fuel: 'diesel', rentalAvailability: 'weekends' },
    }));
    void router;
  });

  it('Post a Bike: motorcycle or scooter only, for rent only; Back returns to Bikes', async () => {
    mockApi({
      'GET /auth/me': () => ok({ id: 'u1', name: 'Ravi Kumar', email: 'r@example.com', role: 'user', avatarUrl: null, language: 'en', status: 'active', permissions: [] }),
      'GET /marketplace/listings': () => page([]),
      'GET /marketplace/categories': () => ok(CATEGORIES_WITH_VEHICLES),
    });
    const { router } = renderApp('/marketplace/create?category=vehicles&type=rent&subcategory=motorcycles');
    expect(await screen.findByRole('heading', { name: 'Post a Bike' })).toBeInTheDocument();
    expect(screen.getByText('Rentals › Bikes')).toBeInTheDocument();
    const types = screen.getByRole('group', { name: 'Bike type' });
    expect(within(types).getAllByRole('button').map((b) => b.textContent)).toEqual(['Motorcycles', 'Scooters']); // never Cars
    expect(screen.queryByRole('button', { name: /^Sell/ })).toBeNull();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Back' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/bike-rentals'));
  });

  it('the Marketplace form sells bikes and cars but never rents them out (rentals are posted from Rentals)', async () => {
    mockApi({
      'GET /auth/me': () => ok({ id: 'u1', name: 'Ravi Kumar', email: 'r@example.com', role: 'user', avatarUrl: null, language: 'en', status: 'active', permissions: [] }),
      'GET /marketplace/categories': () => ok(CATEGORIES_WITH_VEHICLES),
    });
    renderApp('/marketplace/create');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: /Bikes & Cars/ }));
    await user.click(screen.getByRole('button', { name: 'Cars' }));
    expect(screen.queryByRole('button', { name: /^Rent out/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'Next' })).toBeInTheDocument(); // "For sale" chosen by itself
    expect(screen.queryByRole('heading', { name: /Post a (Bike|Car)/ })).toBeNull();
  });
});
