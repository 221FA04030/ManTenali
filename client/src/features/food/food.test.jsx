import { describe, it, expect } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderApp } from '../../test/render.jsx';
import { mockApi, ok, sampleUser } from '../../test/mockApi.js';
import { FOOD_TYPES, typesOf } from './food.js';

const page = (items) => ok(items, { page: 1, limit: 20, total: items.length, totalPages: 1 });
const counts = (over = {}) => ok({ types: FOOD_TYPES.map((x) => ({ key: x.key, count: over[x.key] ?? 0 })) });

const place = (overrides = {}) => ({
  id: 'f1',
  slug: 'paradise-biryani-point',
  name: 'Paradise Biryani Point',
  kind: 'food',
  category: { id: 'food', name: { en: 'Food & Dining' }, slug: 'food-dining' },
  subcategory: { id: 'rest', name: { en: 'Restaurants' }, slug: 'restaurants' },
  area: 'Bose Road',
  addressLine: 'Main Road',
  location: { lat: 16.24, lng: 80.64 },
  photo: null,
  isVerified: true,
  isSeed: false,
  ratingAvg: 4.5,
  ratingCount: 12,
  isOpenNow: null,
  closesAt: null,
  nextOpen: null,
  contact: { phone: '+91 90000 00001', whatsapp: '+91 90000 00001' },
  priceRange: 2,
  food: { cuisines: ['biryani', 'north-indian'], isVegFriendly: false, fromPrice: 40, summary: 'Dum biryani cooked fresh every afternoon.' },
  updatedAt: '2026-12-01T00:00:00.000Z',
  ...overrides,
});

const lastList = (calls) => calls.filter((c) => c.path === '/businesses').at(-1).query;

describe('Food & Drinks screen', () => {
  it('shows the banner, then 10 food and 4 drink categories with photos; counts only where places exist', async () => {
    mockApi({ 'GET /businesses/food-types': () => counts({ biryani: 3, 'fresh-juices': 1 }) });
    renderApp('/food');
    expect(await screen.findByRole('heading', { name: 'Food & Drinks', level: 1 })).toBeInTheDocument();
    expect(screen.getByText('Discover what tastes good in Tenali')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Craving something delicious?' })).toBeInTheDocument();
    expect(screen.getByText('Explore your favourite food around Tenali.')).toBeInTheDocument();

    const food = screen.getByRole('region', { name: 'Food' });
    const drinks = screen.getByRole('region', { name: 'Drinks' });
    const links = (r) => within(r).getAllByRole('link').map((a) => a.getAttribute('href'));
    expect(links(food)).toEqual([
      '/food/biryani',
      '/food/south-indian',
      '/food/north-indian',
      '/food/fast-food',
      '/food/pizza-burgers',
      '/food/chinese',
      '/food/snacks-street-food',
      '/food/bakery-cakes',
      '/food/sweets-desserts',
      '/food/ice-cream',
    ]);
    expect(links(drinks)).toEqual(['/food/fresh-juices', '/food/milkshakes', '/food/tea-coffee', '/food/cool-drinks']);
    // Every card has its own photo with a meaningful description.
    const imgs = screen.getAllByRole('img').filter((i) => i.closest('ul'));
    expect(imgs).toHaveLength(14);
    expect(new Set(imgs.map((i) => i.getAttribute('src'))).size).toBe(14);
    expect(screen.getByRole('img', { name: 'A plate of Hyderabadi chicken biryani' })).toHaveAttribute('loading', 'eager'); // first row: right away
    expect(screen.getByRole('img', { name: 'A chocolate ice cream cone' })).toHaveAttribute('loading', 'lazy');

    const biryani = within(food).getByRole('link', { name: /^Biryani/ });
    await waitFor(() => expect(biryani).toHaveTextContent('3 places'));
    expect(within(drinks).getByRole('link', { name: /^Fresh Juices/ })).toHaveTextContent('1 place');
    expect(within(food).getByRole('link', { name: /^Chinese Food/ })).not.toHaveTextContent(/place/);
    expect(screen.getByRole('link', { name: 'Add a food listing' })).toHaveAttribute('href', '/manage/new?category=food');
  });

  it('search opens all places with the words', async () => {
    const { calls } = mockApi({ 'GET /businesses/food-types': () => counts(), 'GET /businesses': () => page([place()]) });
    const { router } = renderApp('/food');
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText('Search food and places'), 'dum biryani{Enter}');
    await waitFor(() => expect(router.state.location.pathname).toBe('/food/all'));
    await waitFor(() => expect(lastList(calls)).toMatchObject({ kind: 'food', q: 'dum biryani' }));
    expect(lastList(calls)).not.toHaveProperty('foodType');
  });
});

describe('a food category', () => {
  it('lists real places serving it: photo, name, verified, rating from reviews, description, price, area and contact', async () => {
    const { calls } = mockApi({ 'GET /businesses': () => page([place()]), 'GET /favorites': () => ok([]) });
    renderApp('/food/biryani');
    expect(await screen.findByRole('heading', { name: 'Biryani', level: 1 })).toBeInTheDocument();
    await waitFor(() => expect(lastList(calls)).toMatchObject({ kind: 'food', foodType: 'biryani' }));
    const card = (await screen.findByRole('link', { name: 'Paradise Biryani Point' })).closest('article');
    expect(within(card).getByRole('link', { name: 'Paradise Biryani Point' })).toHaveAttribute('href', '/businesses/paradise-biryani-point');
    expect(card).toHaveTextContent('Verified');
    expect(within(card).getByLabelText('Rated 4.5 out of 5 from 12 reviews')).toBeInTheDocument();
    expect(card).toHaveTextContent('Biryani · North Indian Food');
    expect(card).toHaveTextContent('Dum biryani cooked fresh every afternoon.');
    expect(card).toHaveTextContent('From ₹40');
    expect(card).toHaveTextContent('Bose Road');
    expect(within(card).getByRole('link', { name: 'Call - Paradise Biryani Point' })).toHaveAttribute('href', 'tel:+919000000001');
    expect(within(card).getByRole('link', { name: 'WhatsApp - Paradise Biryani Point' })).toBeInTheDocument();
    // No photo of its own: the Biryani photo stands in.
    expect(card.querySelector('img').getAttribute('src')).toMatch(/fd-biryani/);
  });

  it('a place without reviews shows no rating; filters and sort go to the API', async () => {
    const { calls } = mockApi({ 'GET /businesses': () => page([place({ ratingCount: 0, ratingAvg: 0, isVerified: false, food: { cuisines: ['andhra'], isVegFriendly: true, fromPrice: null, summary: null } })]), 'GET /favorites': () => ok([]) });
    renderApp('/food/south-indian');
    const card = (await screen.findByRole('link', { name: 'Paradise Biryani Point' })).closest('article');
    expect(within(card).queryByLabelText(/Rated/)).toBeNull();
    expect(card).toHaveTextContent('South Indian Food'); // an older cuisine, shown as today's type
    expect(card).toHaveTextContent('₹₹ · Moderate');
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Veg-friendly' }));
    await user.click(screen.getByRole('button', { name: 'Open now' }));
    await user.click(screen.getByRole('button', { name: 'Verified' }));
    await user.click(screen.getByRole('button', { name: 'Budget' }));
    await user.selectOptions(screen.getByLabelText('Sort by'), 'rating');
    await waitFor(() =>
      expect(lastList(calls)).toMatchObject({ kind: 'food', foodType: 'south-indian', veg: 'true', openNow: 'true', isVerified: 'true', priceRange: '1', sort: 'rating' }),
    );
    // Switch to another type from the row.
    await user.click(within(screen.getByRole('navigation', { name: 'Food and drink types' })).getByRole('link', { name: 'Ice Cream' }));
    expect(await screen.findByRole('heading', { name: 'Ice Cream', level: 1 })).toBeInTheDocument();
  });

  it('empty: "No food listings here yet." with a way to add one; errors offer Retry', async () => {
    let fail = true;
    mockApi({ 'GET /businesses': () => (fail ? { status: 500, body: { success: false, error: { code: 'INTERNAL', message: 'x' } } } : page([])) });
    renderApp('/food/ice-cream');
    const retry = await screen.findByRole('button', { name: /Try again|Retry/ }, { timeout: 4000 });
    fail = false;
    await userEvent.setup().click(retry);
    expect(await screen.findByText('No food listings here yet.')).toBeInTheDocument();
    expect(screen.getByText('Be the first to add a food listing.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Add a food listing' })).toHaveAttribute('href', '/manage/new?category=food');
  });

  it("Home's combined categories list places serving any of their types", async () => {
    const { calls } = mockApi({ 'GET /businesses': () => page([place()]), 'GET /favorites': () => ok([]) });
    const { unmount } = renderApp('/food/ice-creams-desserts');
    expect(await screen.findByRole('heading', { name: 'Ice Creams & Desserts', level: 1 })).toBeInTheDocument();
    await waitFor(() => expect(lastList(calls)).toMatchObject({ kind: 'food', foodType: 'ice-cream,sweets-desserts' }));
    unmount();
    renderApp('/food/fast-foods');
    expect(await screen.findByRole('heading', { name: 'Fast Foods', level: 1 })).toBeInTheDocument();
    await waitFor(() => expect(lastList(calls)).toMatchObject({ foodType: 'fast-food,pizza-burgers' }));
    for (const [path, heading, type] of [['/food/tiffins', 'Tiffins', 'south-indian'], ['/food/tea', 'Tea', 'tea-coffee'], ['/food/juices', 'Juices', 'fresh-juices'], ['/food/bakery', 'Bakery', 'bakery-cakes']]) {
      const r = renderApp(path);
      expect(await screen.findByRole('heading', { name: heading, level: 1 })).toBeInTheDocument();
      await waitFor(() => expect(lastList(calls)).toMatchObject({ foodType: type }));
      r.unmount();
    }
  });

  it('an unknown category goes back to Food & Drinks', async () => {
    mockApi({ 'GET /businesses/food-types': () => counts() });
    const { router } = renderApp('/food/pasta');
    await waitFor(() => expect(router.state.location.pathname).toBe('/food'));
  });
});

describe('a food place page', () => {
  it('shows what it serves (linked), veg and price, and the menu with prices; Veg only hides non-veg items', async () => {
    mockApi({
      'GET /businesses/paradise-biryani-point': () =>
        ok({
          ...place(),
          description: 'Dum biryani',
          tags: [],
          address: { line: 'Main Road', area: 'Bose Road', pincode: null },
          contact: { phone: '+91 90000 00001', whatsapp: null, email: null, website: null },
          openingHours: [],
          photos: [],
          canManage: false,
          status: 'published',
          food: {
            cuisines: ['biryani'],
            isVegFriendly: true,
            menu: [{ section: 'Biryani', items: [{ name: 'Chicken biryani', price: 180, isVeg: false }, { name: 'Veg biryani', price: 120, isVeg: true }] }],
          },
        }),
    });
    renderApp('/businesses/paradise-biryani-point');
    const menu = (await screen.findByRole('heading', { name: 'Food & menu' })).closest('div');
    expect(within(menu).getByRole('link', { name: 'Biryani' })).toHaveAttribute('href', '/food/biryani');
    expect(menu).toHaveTextContent('₹₹ · Moderate');
    const section = within(menu).getByRole('region', { name: 'Biryani' });
    expect(section).toHaveTextContent('Chicken biryani');
    expect(section).toHaveTextContent('₹180');
    await userEvent.setup().click(within(menu).getByLabelText('Veg items only'));
    expect(within(menu).getByRole('region', { name: 'Biryani' })).not.toHaveTextContent('Chicken biryani');
  });
});

describe('adding a food place', () => {
  it('"Add a food listing" opens the form with Food chosen and the food details shown', async () => {
    mockApi({
      'GET /auth/me': () => ok(sampleUser()),
      'GET /categories': () =>
        ok([
          { id: 'food', slug: 'food-dining', name: { en: 'Food & Dining' }, parentId: null, type: 'business' },
          { id: 'rest', slug: 'restaurants', name: { en: 'Restaurants' }, parentId: 'food', type: 'business' },
          { id: 'health', slug: 'health-medical', name: { en: 'Health & Medical' }, parentId: null, type: 'business' },
        ]),
    });
    renderApp('/manage/new?category=food');
    await waitFor(() => expect(screen.getByLabelText('Main category')).toHaveValue('food'));
    expect(screen.getByRole('heading', { name: 'Food details' })).toBeInTheDocument();
    expect(within(screen.getByRole('group', { name: /What do you serve/ })).getAllByRole('checkbox')).toHaveLength(14);
  });

  it('typesOf maps older cuisines to today\'s types without repeats', () => {
    expect(typesOf(['bakery-sweets', 'sweets-desserts', 'cafe', 'multi-cuisine']).map((x) => x.key)).toEqual(['bakery-cakes', 'sweets-desserts', 'tea-coffee']);
  });
});
