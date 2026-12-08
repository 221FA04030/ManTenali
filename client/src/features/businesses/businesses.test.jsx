import { describe, it, expect, vi, afterEach } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderApp } from '../../test/render.jsx';
import { mockApi, ok, sampleUser } from '../../test/mockApi.js';
import { toPayload } from './components/BusinessForm.jsx';
import { hoursToRows, rowsToHours } from './components/HoursEditor.jsx';

const card = (overrides = {}) => ({
  id: 'b1',
  slug: 'annapurna-tiffins',
  name: 'Annapurna Tiffins',
  kind: 'food',
  category: { id: 'c1', name: { en: 'Tiffin Centres', te: 'టిఫిన్ సెంటర్లు' }, slug: 'tiffin-centres', icon: 'coffee' },
  area: 'Near campus',
  location: { lat: 16.24, lng: 80.64 },
  photo: null,
  isVerified: false,
  isSeed: true,
  ratingAvg: 0,
  ratingCount: 0,
  isOpenNow: true,
  contact: { phone: '+91 90000 00004', whatsapp: '9000000004' },
  updatedAt: new Date().toISOString(),
  ...overrides,
});
const page = (items, metaOverrides = {}) => ok(items, { page: 1, limit: 20, total: items.length, totalPages: 1, ...metaOverrides });

afterEach(() => vi.unstubAllGlobals?.());

describe('business list', () => {
  it('shows cards with badges and one-tap contact actions', async () => {
    mockApi({ 'GET /businesses': () => page([card()]), 'GET /categories': () => ok([]) });
    renderApp('/businesses');
    const article = (await screen.findByText('Annapurna Tiffins')).closest('article');
    expect(within(article).getByText('Sample data')).toBeInTheDocument();
    expect(within(article).getByText('Open now')).toBeInTheDocument();
    // One main action on the card (Call); WhatsApp and Directions are in the "more" menu.
    expect(within(article).getByRole('link', { name: /Call - Annapurna/ })).toHaveAttribute('href', 'tel:+919000000004');
    expect(within(article).queryByRole('link', { name: /WhatsApp - Annapurna|Directions - Annapurna/ })).toBeNull();
    await userEvent.setup().click(within(article).getByRole('button', { name: 'More actions for Annapurna Tiffins' }));
    const menu = await screen.findByRole('dialog', { name: 'Annapurna Tiffins' });
    expect(within(menu).getByRole('link', { name: /WhatsApp - Annapurna/ })).toHaveAttribute('href', 'https://wa.me/919000000004');
    expect(within(menu).getByRole('link', { name: /Directions - Annapurna/ }).getAttribute('href')).toContain('destination=16.24,80.64');
    expect(within(menu).getByRole('link', { name: 'View details' })).toHaveAttribute('href', '/businesses/annapurna-tiffins');
    expect(screen.getByText('1 result')).toBeInTheDocument();
  });

  it('applies filters through the URL and API query', async () => {
    const { calls } = mockApi({ 'GET /businesses': () => page([card()]), 'GET /categories': () => ok([]) });
    const { router } = renderApp('/businesses');
    const user = userEvent.setup();
    await screen.findByText('Annapurna Tiffins');
    // Type and "Open now" live in the Filters sheet.
    await user.click(screen.getByRole('button', { name: 'Sort / Filter' }));
    const sheet = screen.getByRole('dialog', { name: 'Sort and filter' });
    expect(within(sheet).queryByRole('button', { name: 'Food' })).toBeNull(); // Food is no longer a choice
    await user.click(within(sheet).getByRole('button', { name: 'Shops' }));
    await user.click(within(sheet).getByRole('button', { name: 'Open now' }));
    // Sort is in the same sheet (reference "SORT/FILTER").
    await user.click(within(sheet).getByRole('button', { name: 'Top rated' }));
    await waitFor(() => expect(router.state.location.search).toContain('kind=shop'));
    await waitFor(() => {
      const last = calls.filter((c) => c.path === '/businesses').at(-1);
      expect(last.query).toMatchObject({ kind: 'shop', openNow: 'true', sort: 'rating', page: '1', limit: '20' });
    });
    await user.click(within(sheet).getByRole('button', { name: 'Show 1 result' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    // Selected filters show as removable chips; the button shows how many.
    expect(screen.getByRole('button', { name: 'Sort / Filter, 2 selected' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Remove filter: Open now' }));
    await waitFor(() => expect(router.state.location.search).not.toContain('openNow'));
    expect(router.state.location.search).toContain('kind=shop');
  });

  it('asks for location only on "Near me" and then sorts by distance', async () => {
    const getCurrentPosition = vi.fn((success) => success({ coords: { latitude: 16.23791, longitude: 80.64441 } }));
    vi.stubGlobal('navigator', { ...navigator, geolocation: { getCurrentPosition } });
    const { calls } = mockApi({ 'GET /businesses': () => page([card({ distanceM: 420 })]), 'GET /categories': () => ok([]) });
    renderApp('/businesses');
    const user = userEvent.setup();
    await screen.findByText('Annapurna Tiffins');
    expect(getCurrentPosition).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Near me' }));
    await waitFor(() => {
      const last = calls.filter((c) => c.path === '/businesses').at(-1);
      expect(last.query).toMatchObject({ lat: '16.23791', lng: '80.64441', sort: 'distance' });
    });
    expect(await screen.findByText('420 m')).toBeInTheDocument();
  });

  it('Health & Medical (the Hospital section): one compact row of types, Near me and All areas, server-filtered listings', async () => {
    const cat = (id, slug, en, parentId = null) => ({ id, slug, name: { en, te: null }, type: 'business', parentId, icon: null, sortOrder: 0, isActive: true });
    const categories = [
      cat('c-health', 'health-medical', 'Health & Medical'),
      cat('s-hosp', 'hospitals', 'Hospitals', 'c-health'),
      cat('s-clinic', 'clinics', 'Clinics', 'c-health'),
      cat('s-dental', 'dental-clinics', 'Dental Clinics', 'c-health'),
      cat('c-edu', 'education', 'Education'),
    ];
    const hospital = card({
      id: 'b9', slug: 'sai-hospital', name: 'Sai Hospital', kind: 'service', isVerified: true,
      category: { id: 'c-health', name: { en: 'Health & Medical' }, slug: 'health-medical', icon: 'heart-pulse' },
      subcategory: { id: 's-hosp', name: { en: 'Hospitals' }, slug: 'hospitals', icon: 'hospital' },
    });
    const { calls } = mockApi({ 'GET /businesses': () => page([hospital]), 'GET /categories': () => ok(categories) });
    renderApp('/businesses?categoryId=c-health');
    expect(await screen.findByRole('heading', { name: 'Health & Medical', level: 1 })).toBeInTheDocument();

    // One compact row: All + the types. No row of main categories here.
    const types = screen.getByRole('group', { name: 'Business type' });
    expect(within(types).getAllByRole('button').map((b) => b.textContent)).toEqual(['All Health & Medical', 'Hospitals', 'Clinics', 'Dental Clinics']);
    expect(types).toHaveClass('overflow-x-auto');
    expect(screen.queryByRole('group', { name: 'Category' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Education' })).toBeNull();

    const article = (await screen.findByText('Sai Hospital')).closest('article');
    expect(article).toHaveTextContent('Hospitals');
    expect(within(article).getByRole('link', { name: /Call - Sai Hospital/ })).toHaveAttribute('href', 'tel:+919000000004');
    expect(calls.filter((c) => c.path === '/businesses').at(-1).query).toEqual({ categoryId: 'c-health', page: '1', limit: '20' });

    // The Hospitals type asks the server for that subcategory.
    const user = userEvent.setup();
    await user.click(within(types).getByRole('button', { name: 'Hospitals' }));
    await waitFor(() => expect(calls.filter((c) => c.path === '/businesses').at(-1).query).toEqual({ categoryId: 'c-health', subcategoryId: 's-hosp', page: '1', limit: '20' }));
    await user.click(within(types).getByRole('button', { name: 'All Health & Medical' }));
    await waitFor(() => expect(calls.filter((c) => c.path === '/businesses').at(-1).query).toEqual({ categoryId: 'c-health', page: '1', limit: '20' }));

    // A chosen area is sent to the server, which never hides hospitals by it (they are town-wide).
    expect(screen.getByRole('button', { name: 'Near me' })).toBeInTheDocument();
    await user.selectOptions(screen.getByRole('combobox', { name: 'Area' }), 'Hostels');
    await waitFor(() => expect(calls.filter((c) => c.path === '/businesses').at(-1).query).toMatchObject({ categoryId: 'c-health', area: 'Hostels' }));
  });

  describe('feature-aware category screens', () => {
    const cat = (id, slug, en, parentId = null) => ({ id, slug, name: { en, te: null }, type: 'business', parentId, icon: null, sortOrder: 0, isActive: true });
    const categories = [
      cat('c-health', 'health-medical', 'Health & Medical'),
      cat('s-hosp', 'hospitals', 'Hospitals', 'c-health'),
      cat('s-clinic', 'clinics', 'Clinics', 'c-health'),
      cat('s-pharm', 'pharmacies', 'Pharmacies', 'c-health'),
      cat('c-edu', 'education', 'Education'),
      cat('s-school', 'schools', 'Schools', 'c-edu'),
      cat('s-college', 'colleges', 'Colleges', 'c-edu'),
      cat('c-shop', 'shopping', 'Shopping'),
    ];
    const lastQuery = (calls) => calls.filter((c) => c.path === '/businesses').at(-1).query;

    it('Health & Medical: compact top (no green block), only medical types, its own filters', async () => {
      const { calls } = mockApi({ 'GET /businesses': () => page([card()]), 'GET /categories': () => ok(categories) });
      renderApp('/businesses?categoryId=c-health');
      const heading = await screen.findByRole('heading', { name: 'Health & Medical', level: 1 });
      const top = heading.closest('header');
      expect(top).toHaveClass('bg-white');
      expect(top).not.toHaveClass('bg-brand-700');
      expect(within(top).getByText('Find healthcare facilities near you.')).toBeInTheDocument(); // short subtitle
      expect(within(top).getByRole('searchbox', { name: 'Search hospitals, clinics, pharmacies, labs' })).toBeInTheDocument();
      // Location controls live in the compact top.
      expect(within(top).getByRole('button', { name: 'Near me' })).toBeInTheDocument();
      expect(within(top).getByRole('combobox', { name: 'Area' })).toBeInTheDocument();
      // No row of every main category; only this feature's subcategories.
      expect(screen.queryByRole('group', { name: 'Category' })).toBeNull();
      const types = screen.getByRole('group', { name: 'Business type' });
      expect(within(types).getAllByRole('button').map((b) => b.textContent)).toEqual(['All Health & Medical', 'Hospitals', 'Clinics', 'Pharmacies']);
      expect(within(types).queryByRole('button', { name: 'Schools' })).toBeNull();
      // Count and Sort / Filter share one row; the sheet has only Health's options.
      expect(screen.getByText('1 result')).toBeInTheDocument();
      const user = userEvent.setup();
      await user.click(screen.getByRole('button', { name: 'Sort / Filter' }));
      const sheet = screen.getByRole('dialog', { name: 'Sort and filter' });
      expect(within(sheet).getByRole('button', { name: 'Open now' })).toBeInTheDocument();
      expect(within(sheet).getByRole('button', { name: 'Top rated' })).toBeInTheDocument();
      expect(within(sheet).queryByRole('button', { name: 'Food' })).toBeNull(); // no Food / Shop / Service choice
      await user.click(within(sheet).getByRole('button', { name: 'Open now' }));
      await waitFor(() => expect(lastQuery(calls)).toMatchObject({ categoryId: 'c-health', openNow: 'true' }));
    });

    it('Health & Medical: in-page search sends q (debounced, once), and an empty result has its own message and link', async () => {
      const { calls } = mockApi({ 'GET /businesses': ({ query }) => page(query.q === 'zzz' ? [] : [card()]), 'GET /categories': () => ok(categories) });
      renderApp('/businesses?categoryId=c-health');
      const box = await screen.findByRole('searchbox', { name: 'Search hospitals, clinics, pharmacies, labs' });
      const user = userEvent.setup();
      expect(await screen.findByRole('link', { name: /Add a healthcare facility/ })).toHaveAttribute('href', '/manage/new');
      await user.type(box, 'zzz');
      await waitFor(() => expect(lastQuery(calls)).toMatchObject({ categoryId: 'c-health', q: 'zzz' }));
      // One request for the whole word, not one per letter.
      expect(calls.filter((c) => c.path === '/businesses' && c.query.q && c.query.q !== 'zzz')).toHaveLength(0);
      expect(await screen.findByText('No healthcare facilities found in this area.')).toBeInTheDocument();
      // The chosen search counts as a filter, so the empty state offers to clear it.
      await user.click(screen.getByRole('button', { name: 'Clear filters' }));
      await waitFor(() => expect(lastQuery(calls).q).toBeUndefined());
    });

    it('Education: only education types, no "Open now"; filters from another feature are dropped', async () => {
      const { calls } = mockApi({ 'GET /businesses': () => page([card()]), 'GET /categories': () => ok(categories) });
      // Carried over from Health: a medical subcategory and "open now".
      renderApp('/businesses?categoryId=c-edu&subcategoryId=s-hosp&openNow=true');
      expect(await screen.findByRole('heading', { name: 'Education', level: 1 })).toBeInTheDocument();
      const types = screen.getByRole('group', { name: 'Business type' });
      expect(within(types).getAllByRole('button').map((b) => b.textContent)).toEqual(['All Education', 'Schools', 'Colleges']);
      expect(within(types).getByRole('button', { name: 'All Education' })).toHaveAttribute('aria-pressed', 'true');
      await waitFor(() => expect(lastQuery(calls)).toEqual({ categoryId: 'c-edu', page: '1', limit: '20' }));
      const user = userEvent.setup();
      await user.click(screen.getByRole('button', { name: 'Sort / Filter' }));
      const sheet = screen.getByRole('dialog', { name: 'Sort and filter' });
      expect(within(sheet).queryByRole('button', { name: 'Open now' })).toBeNull();
      expect(within(sheet).getByRole('button', { name: 'Verified' })).toBeInTheDocument();
      expect(within(sheet).getByRole('button', { name: 'Top rated' })).toBeInTheDocument();
    });

    it('changing the area keeps the chosen type', async () => {
      const { calls } = mockApi({ 'GET /businesses': () => page([card()]), 'GET /categories': () => ok(categories) });
      renderApp('/businesses?categoryId=c-health&subcategoryId=s-clinic');
      await screen.findByRole('heading', { name: 'Health & Medical', level: 1 });
      const user = userEvent.setup();
      await user.selectOptions(screen.getByRole('combobox', { name: 'Area' }), 'Hostels');
      await waitFor(() => expect(lastQuery(calls)).toMatchObject({ categoryId: 'c-health', subcategoryId: 's-clinic', area: 'Hostels' }));
      expect(screen.getByRole('button', { name: 'Clinics' })).toHaveAttribute('aria-pressed', 'true');
    });
  });

  describe('Services (home, vehicle and repair professionals)', () => {
    const cat = (id, slug, en, parentId = null) => ({ id, slug, name: { en, te: null }, type: 'business', parentId, icon: null, sortOrder: 0, isActive: true });
    const categories = [
      cat('c-home', 'home-repairs', 'Home & Repairs'),
      cat('s-plumb', 'plumbers', 'Plumbers', 'c-home'),
      cat('s-elec', 'electricians', 'Electricians', 'c-home'),
      cat('c-veh', 'vehicles-transport', 'Vehicles & Transport'),
      cat('s-bike', 'bike-repair', 'Bike & Scooter Mechanics', 'c-veh'),
      cat('s-car', 'car-repair', 'Car Mechanics', 'c-veh'),
      cat('s-rent', 'vehicle-rentals', 'Rentals', 'c-veh'), // not a repair service
      cat('c-other', 'other-services', 'Other Local Services'),
      cat('s-mobile', 'mobile-repair', 'Mobile Phone Repair', 'c-other'),
      cat('c-pro', 'professional-services', 'Professional Services'),
      cat('s-law', 'lawyers', 'Lawyers', 'c-pro'),
    ];
    const mechanic = card({
      id: 'b5', slug: 'sai-bike-works', name: 'Sai Bike Works', kind: 'service', isVerified: true, isSeed: false, ratingAvg: 4.6, ratingCount: 12, area: 'Hostels',
      category: { id: 'c-veh', name: { en: 'Vehicles & Transport' }, slug: 'vehicles-transport', icon: 'car' },
      subcategory: { id: 's-bike', name: { en: 'Bike & Scooter Mechanics' }, slug: 'bike-repair', icon: 'bike' },
      location: null, isOpenNow: false, closesAt: null, nextOpen: { inDays: 0, day: 3, time: '08:00' },
    });
    const lastQuery = (calls) => calls.filter((c) => c.path === '/businesses').at(-1).query;

    it('shows round service categories, filter chips and provider cards with Call and WhatsApp', async () => {
      const { calls } = mockApi({ 'GET /businesses': () => page([mechanic]), 'GET /categories': () => ok(categories), 'GET /favorites': () => ok([]) });
      renderApp('/businesses?kind=service');
      expect(await screen.findByRole('heading', { name: 'Services', level: 1 })).toBeInTheDocument();
      const tiles = await screen.findByRole('navigation', { name: 'Service categories' });
      // Only the types present in the data, in the screen's order; never lawyers or rentals.
      expect(within(tiles).getAllByRole('button').map((b) => b.textContent)).toEqual(['All Services', 'Electrician', 'Plumbing', 'Mobile Repair', 'Vehicle Repair']);
      expect(within(tiles).getByRole('button', { name: 'All Services' })).toHaveAttribute('aria-pressed', 'true');
      const chips = screen.getByRole('group', { name: 'Filter providers' });
      expect(within(chips).getAllByRole('button').map((b) => b.textContent)).toEqual(['All', 'Verified', 'Top Rated', 'Most Popular']);
      await waitFor(() => expect(lastQuery(calls)).toMatchObject({ kind: 'service', categoryIds: 'c-home,c-veh,c-other' }));
      // Every call waits for the categories, so other kinds of service are never listed.
      expect(calls.filter((c) => c.path === '/businesses').every((c) => c.query.categoryIds)).toBe(true);

      const article = (await screen.findByText('Sai Bike Works')).closest('article');
      expect(article).toHaveTextContent('Hostels');
      expect(article).toHaveTextContent('4.6');
      expect(article).toHaveTextContent('Verified');
      expect(within(article).getByText('Closed · Opens at 8:00 AM')).toHaveClass('text-red-600');
      expect(within(article).getByRole('link', { name: 'Sai Bike Works' })).toHaveAttribute('href', '/businesses/sai-bike-works');
      expect(within(article).getByRole('link', { name: /Call - Sai Bike Works/ })).toHaveAttribute('href', 'tel:+919000000004');
      expect(within(article).getByRole('link', { name: /WhatsApp - Sai Bike Works/ })).toHaveAttribute('href', 'https://wa.me/919000000004');
      expect(within(article).getByRole('button', { name: 'Save - Sai Bike Works' })).toHaveAttribute('aria-pressed', 'false');
    });

    it('filters by category, chip and search, and keeps the choice when the area changes', async () => {
      const { calls } = mockApi({ 'GET /businesses': () => page([mechanic]), 'GET /categories': () => ok(categories), 'GET /favorites': () => ok([]) });
      renderApp('/businesses?kind=service');
      const user = userEvent.setup();
      await user.click(await screen.findByRole('button', { name: 'Vehicle Repair' }));
      expect(await screen.findByRole('heading', { name: 'Vehicle Repair', level: 1 })).toBeInTheDocument();
      await waitFor(() => expect(lastQuery(calls)).toEqual({ kind: 'service', categoryIds: 's-car,s-bike', page: '1', limit: '20' }));

      await user.click(screen.getByRole('button', { name: 'Verified' }));
      await waitFor(() => expect(lastQuery(calls)).toMatchObject({ categoryIds: 's-car,s-bike', isVerified: 'true' }));
      await user.click(screen.getByRole('button', { name: 'Top Rated' }));
      await waitFor(() => expect(lastQuery(calls)).toMatchObject({ sort: 'rating' }));
      expect(lastQuery(calls).isVerified).toBeUndefined();
      await user.click(screen.getByRole('button', { name: 'Most Popular' }));
      await waitFor(() => expect(lastQuery(calls)).toMatchObject({ sort: 'popular' }));

      await user.click(screen.getByRole('button', { name: 'Search services' }));
      await user.type(screen.getByRole('searchbox'), 'sai{Enter}');
      await waitFor(() => expect(lastQuery(calls)).toMatchObject({ q: 'sai', sort: 'popular', categoryIds: 's-car,s-bike' }));

      await user.selectOptions(screen.getByRole('combobox', { name: 'Area' }), 'Hostels');
      await waitFor(() => expect(lastQuery(calls)).toMatchObject({ categoryIds: 's-car,s-bike', area: 'Hostels', sort: 'popular' }));
    });

    it('saves a provider with the heart', async () => {
      const { calls } = mockApi({
        'GET /businesses': () => page([mechanic]),
        'GET /categories': () => ok(categories),
        'GET /favorites': () => ok([]),
        'POST /favorites': () => ok({ id: 'f1', targetType: 'business', targetId: 'b5' }),
      });
      renderApp('/businesses?kind=service');
      const heart = await screen.findByRole('button', { name: 'Save - Sai Bike Works' });
      await waitFor(() => expect(heart).toBeEnabled());
      await userEvent.setup().click(heart);
      await waitFor(() => expect(calls.some((c) => c.method === 'POST' && c.path === '/favorites')).toBe(true));
      expect(calls.find((c) => c.method === 'POST' && c.path === '/favorites').body).toEqual({ targetType: 'business', targetId: 'b5' });
    });

    it('shows an empty state with Clear filters, an error with Retry, and loads more', async () => {
      let fail = true;
      const { calls } = mockApi({
        'GET /businesses': ({ query }) => {
          if (fail) return { status: 500, body: { success: false, error: { code: 'INTERNAL', message: 'x' } } };
          if (query.q === 'nothing') return page([]);
          return query.page === '2' ? page([card({ id: 'b9', slug: 'b9', name: 'Second Page Repairs', kind: 'service' })], { page: 2, total: 21, totalPages: 2 }) : page([mechanic], { total: 21, totalPages: 2 });
        },
        'GET /categories': () => ok(categories),
        'GET /favorites': () => ok([]),
      });
      renderApp('/businesses?kind=service&q=nothing');
      const retry = await screen.findByRole('button', { name: /Try again|Retry/ }, { timeout: 4000 });
      fail = false;
      await userEvent.setup().click(retry);
      expect(await screen.findByText('No service providers found nearby.')).toBeInTheDocument();
      await userEvent.setup().click(screen.getByRole('button', { name: 'Clear filters' }));
      expect(await screen.findByText('Sai Bike Works')).toBeInTheDocument();
      await userEvent.setup().click(screen.getByRole('button', { name: 'Load more' }));
      expect(await screen.findByText('Second Page Repairs')).toBeInTheDocument();
      expect(calls.some((c) => c.path === '/businesses' && c.query.page === '2')).toBe(true);
    });
  });

  it('the full directory lists the main categories the server offers (Food and Local Businesses are not among them)', async () => {
    const cat = (id, slug, en) => ({ id, slug, name: { en, te: null }, type: 'business', parentId: null, icon: null, sortOrder: 0, isActive: true });
    mockApi({ 'GET /businesses': () => page([card()]), 'GET /categories': () => ok([cat('c-health', 'health-medical', 'Health & Medical'), cat('c-edu', 'education', 'Education')]) });
    renderApp('/businesses');
    const row = await screen.findByRole('group', { name: 'Category' });
    expect(within(row).getAllByRole('button').map((b) => b.textContent)).toEqual(['All categories', 'Health & Medical', 'Education']);
    expect(within(row).queryByRole('button', { name: /Food|Local Businesses|Shopping/ })).toBeNull();
  });

  it('an empty list offers to clear the chosen filters', async () => {
    const { calls } = mockApi({ 'GET /businesses': () => page([]), 'GET /categories': () => ok([]) });
    renderApp('/businesses?openNow=true&isVerified=true');
    expect(await screen.findByText('No listings found.')).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Clear filters' }));
    await waitFor(() => expect(calls.filter((c) => c.path === '/businesses').at(-1).query).toEqual({ page: '1', limit: '20' }));
  });

  it('shows empty and error states with retry', async () => {
    let fail = true;
    mockApi({
      'GET /businesses': () =>
        fail ? { status: 500, body: { success: false, error: { code: 'INTERNAL_ERROR', message: 'x' } } } : page([]),
      'GET /categories': () => ok([]),
    });
    renderApp('/businesses');
    const user = userEvent.setup();
    expect(await screen.findByText('Something went wrong', {}, { timeout: 4000 })).toBeInTheDocument();
    fail = false;
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('No listings found.')).toBeInTheDocument();
  });

  it('loads more pages', async () => {
    mockApi({
      'GET /businesses': ({ query }) =>
        query.page === '1'
          ? page([card()], { total: 2, totalPages: 2 })
          : ok([card({ id: 'b2', slug: 'second', name: 'Second Shop' })], { page: 2, limit: 20, total: 2, totalPages: 2 }),
      'GET /categories': () => ok([]),
    });
    renderApp('/businesses');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Load more' }));
    expect(await screen.findByText('Second Shop')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Load more' })).toBeNull();
  });
});

describe('business detail', () => {
  const detail = (overrides = {}) => ({
    ...card(),
    description: 'Idli and dosa',
    tags: ['tiffin'],
    address: { line: 'Near campus', area: 'Near campus', pincode: '522201' },
    contact: { phone: '+91 90000 00004', whatsapp: null, email: null, website: null },
    openingHours: [{ day: 1, open: '06:00', close: '11:30', closed: false }, { day: 0, open: null, close: null, closed: true }],
    photos: [],
    verifiedAt: null,
    canManage: false,
    ...overrides,
  });

  it('shows details, hours and contact actions', async () => {
    mockApi({ 'GET /businesses/annapurna-tiffins': () => ok(detail()) });
    renderApp('/businesses/annapurna-tiffins');
    expect(await screen.findByRole('heading', { name: 'Annapurna Tiffins', level: 2 })).toBeInTheDocument();
    expect(screen.getByText('Idli and dosa')).toBeInTheDocument();
    expect(screen.getByRole('table')).toHaveTextContent('Sunday');
    expect(screen.getByRole('table')).toHaveTextContent('Closed');
    expect(screen.getByRole('link', { name: /Call - Annapurna/ })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /WhatsApp/ })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Edit' })).toBeNull();
  });

  it('shows an edit link to managers and a not-found state', async () => {
    mockApi({
      'GET /businesses/annapurna-tiffins': () => ok(detail({ canManage: true, status: 'draft' })),
      'GET /businesses/missing': () => ({ status: 404, body: { success: false, error: { code: 'NOT_FOUND', message: 'x' } } }),
    });
    const { unmount } = renderApp('/businesses/annapurna-tiffins');
    expect(await screen.findByRole('link', { name: 'Edit' })).toHaveAttribute('href', '/manage/businesses/b1');
    expect(screen.getByText('Draft')).toBeInTheDocument();
    unmount();
    renderApp('/businesses/missing');
    expect(await screen.findByText('Business not found')).toBeInTheDocument();
  });
});

describe('business form helpers', () => {
  const base = {
    name: ' Shop ', categoryId: 'c1', kind: 'shop', status: 'published', description: ' Hi ', tags: 'a, b, ,a',
    line: 'Road', area: 'On campus', pincode: '', lat: '16.2', lng: '80.6',
    phone: '', whatsapp: '', email: '', website: '', hours: hoursToRows([]), photos: [], owner: null,
  };

  it('owners send only owner-editable fields', () => {
    const p = toPayload(base, 'owner');
    expect(Object.keys(p).sort()).toEqual(['contact', 'description', 'openingHours', 'photos', 'tags']);
    expect(p.tags).toEqual(['a', 'b', 'a']);
  });

  it('admins send placement fields and only changed owners', () => {
    const created = toPayload({ ...base, owner: { id: 'u1' } }, 'admin');
    expect(created).toMatchObject({ name: 'Shop', location: { lat: 16.2, lng: 80.6 }, ownerId: 'u1' });
    const unchanged = toPayload({ ...base, owner: { id: 'u1' } }, 'admin', { ownerId: 'u1' });
    expect(unchanged.ownerId).toBeUndefined();
    const removed = toPayload({ ...base, owner: null }, 'admin', { ownerId: 'u1' });
    expect(removed.ownerId).toBeNull();
  });

  it('converts hours rows to API slots', () => {
    const rows = hoursToRows([{ day: 1, open: '09:00', close: '18:00' }, { day: 0, closed: true }]);
    expect(rowsToHours(rows)).toEqual([{ day: 1, open: '09:00', close: '18:00' }, { day: 0, closed: true }]);
  });
});

describe('admin and owner screens', () => {
  const adminRow = { id: 'b1', slug: 'shop-one', name: 'Shop One', kind: 'shop', area: 'Vadlamudi', status: 'draft', isVerified: false, isSeed: false, owner: null, updatedAt: new Date().toISOString() };

  it('admin publishes drafts, verifies and archives live listings (with confirmation)', async () => {
    const live = { ...adminRow, id: 'b2', slug: 'shop-two', name: 'Shop Two', status: 'published' };
    const { calls } = mockApi({
      'GET /auth/me': () => ok(sampleUser({ role: 'admin' })),
      'GET /admin/businesses': () => ok([adminRow, live], { page: 1, limit: 20, total: 2, totalPages: 1 }),
      'PATCH /businesses/b1': ({ body }) => ok({ ...adminRow, ...body }),
      'PATCH /admin/businesses/b2/verify': ({ body }) => ok({ id: 'b2', ...body }),
      'DELETE /businesses/b2': () => ok({ id: 'b2', status: 'archived' }),
    });
    renderApp('/admin/businesses');
    const user = userEvent.setup();
    const draftCard = (await screen.findByText('Shop One')).closest('li');
    expect(within(draftCard).queryByRole('button', { name: /^Verify/ })).toBeNull(); // only live listings can be verified
    await user.click(within(draftCard).getByRole('button', { name: /Publish/ }));
    const liveCard = screen.getByText('Shop Two').closest('li');
    await user.click(within(liveCard).getByRole('button', { name: /^Verify/ }));
    await user.click(within(liveCard).getByRole('button', { name: /Archive/ }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Archive' }));
    await waitFor(() => expect(calls.some((c) => c.method === 'DELETE' && c.path === '/businesses/b2')).toBe(true));
    expect(calls.find((c) => c.method === 'PATCH' && c.path === '/businesses/b1').body).toEqual({ status: 'published' });
    expect(calls.find((c) => c.path === '/admin/businesses/b2/verify').body).toEqual({ isVerified: true });
  });

  it('non-admins cannot open admin business screens', async () => {
    mockApi({ 'GET /auth/me': () => ok(sampleUser({ role: 'owner' })) });
    renderApp('/admin/businesses');
    expect(await screen.findAllByText('Not allowed')).not.toHaveLength(0);
  });

  it('owner edits only owner fields from the manage page', async () => {
    const { calls } = mockApi({
      'GET /auth/me': () => ok(sampleUser({ role: 'owner' })),
      'GET /businesses/mine/b1': () =>
        ok({
          ...card({ id: 'b1', slug: 'shop-one', name: 'Shop One' }),
          description: 'Old',
          tags: [],
          address: { line: 'x', area: 'Vadlamudi', pincode: null },
          contact: { phone: null, whatsapp: null, email: null, website: null },
          openingHours: [],
          photos: [],
          canManage: true,
          status: 'published',
        }),
      'PATCH /businesses/b1': ({ body }) => ok({ id: 'b1', ...body }),
    });
    renderApp('/manage/businesses/b1');
    const user = userEvent.setup();
    const desc = await screen.findByLabelText('Description');
    expect(screen.queryByLabelText('Business name')).toBeNull();
    await user.clear(desc);
    await user.type(desc, 'Fresh tiffins daily');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(calls.some((c) => c.method === 'PATCH')).toBe(true));
    const body = calls.find((c) => c.method === 'PATCH').body;
    expect(body.description).toBe('Fresh tiffins daily');
    expect(body).not.toHaveProperty('status');
    expect(body).not.toHaveProperty('name');
  });
});
