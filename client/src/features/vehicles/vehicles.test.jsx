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
const listCalls = (calls) => calls.filter((c) => c.path === '/marketplace/listings').map((c) => c.query);

describe('Bike & Car Rentals', () => {
  it('the screen offers Bike Rentals and Car Rentals, each opening its own list', async () => {
    mockApi({ 'GET /marketplace/listings': () => page([]) });
    const { router } = renderApp('/vehicle-rentals');
    expect(await screen.findByRole('heading', { name: 'Bike & Car Rentals', level: 1 })).toBeInTheDocument();
    const bikes = screen.getByRole('region', { name: 'Bike Rentals' });
    const cars = screen.getByRole('region', { name: 'Car Rentals' });
    expect(within(bikes).getByRole('link', { name: /Bike Rentals/ })).toHaveAttribute('href', '/bike-rentals');
    expect(within(bikes).getByRole('link', { name: 'Scooters' })).toHaveAttribute('href', '/bike-rentals?type=scooters');
    expect(within(cars).getByRole('link', { name: /Car Rentals/ })).toHaveAttribute('href', '/car-rentals');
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
    expect(screen.getByRole('link', { name: /Rent out your bike or car/ })).toHaveAttribute('href', '/marketplace/create');
  });
});
