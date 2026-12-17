import { describe, it, expect, vi, afterEach } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderApp } from '../../test/render.jsx';
import { mockApi, ok } from '../../test/mockApi.js';
import i18n from '../../app/i18n.js';

const business = (o = {}) => ({
  id: 'b1', slug: 'biryani-point', name: 'Biryani Point', kind: 'food', category: { id: 'c1', name: { en: 'Food & Dining' } }, subcategory: null,
  area: 'Vadlamudi', addressLine: 'Vadlamudi', location: null, photo: null, isVerified: true, isSeed: false, ratingAvg: 0, ratingCount: 0,
  isOpenNow: true, contact: { phone: '+919000000001', whatsapp: null }, priceRange: 2, food: { cuisines: ['biryani'], isVegFriendly: false }, updatedAt: '2026-11-25T04:00:00.000Z', ...o,
});
const offer = (o = {}) => ({
  id: 'o1', businessId: 'b1', business: { id: 'b1', name: 'Biryani Point', slug: 'biryani-point', area: 'Vadlamudi' }, title: 'Biryani combo for two', description: '',
  discountLabel: '20% off', couponCode: null, terms: 'x', redemptionInstructions: '', image: null, validFrom: '2026-11-20T00:00:00.000Z', validTo: '2026-12-30T00:00:00.000Z',
  validFromDate: '2026-11-20', validToDate: '2026-12-30', isSeed: false, canManage: false, ...o,
});
const news = (o = {}) => ({
  id: 'n1', slug: 'biryani-fair', title: 'Biryani stalls at the fair', summary: 'Twenty stalls this weekend.', type: 'opportunity', category: null, coverImage: null,
  sourceName: 'ManaVignan desk', sourceUrl: null, publishedAt: '2026-11-25T04:00:00.000Z', updatedAt: '2026-11-25T04:00:00.000Z', validUntil: null, validUntilLocal: null,
  isPinned: false, isExpired: false, isSeed: false, ...o,
});
const result = (data, meta) => ok({ query: 'biryani', type: 'all', fuzzy: false, ...data }, meta);
const allResults = (o = {}) =>
  result({
    counts: { business: 7, offer: 1, event: 0, news: 1, all: 9 },
    groups: { business: [business(), business({ id: 'b2', slug: 'b2', name: 'Paradise Biryani' })], offer: [offer()], event: [], news: [news()] },
    ...o,
  });

afterEach(() => vi.unstubAllGlobals());

describe('/search', () => {
  it('shows a prompt before searching and a hint for very short queries', async () => {
    const { unmount } = renderApp('/search');
    expect(await screen.findByRole('heading', { name: 'Search ManaVignan' })).toBeInTheDocument();
    unmount();
    renderApp('/search?q=b');
    expect(await screen.findByText('Type at least 2 characters to search.')).toBeInTheDocument();
  });

  it('groups results by type with counts and tabs; "See all" opens the tab with load more', async () => {
    const { calls } = mockApi({
      'GET /search': ({ query }) =>
        query.type === 'business'
          ? result(
              { type: 'business', counts: { business: 7, offer: 1, event: 0, news: 1, all: 9 }, groups: { business: [business(), business({ id: `k${query.page}`, slug: `k${query.page}`, name: `Kirana page ${query.page}` })] } },
              { page: Number(query.page), limit: 20, total: 7, totalPages: 2, capped: false },
            )
          : allResults(),
    });
    const { router } = renderApp('/search?q=biryani');
    const user = userEvent.setup();
    expect(await screen.findByRole('heading', { name: 'Businesses (7)' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Offers (1)' })).toBeInTheDocument();
    // Careers was removed (Dec 2026): the server may still count news, the app shows none of it.
    expect(screen.queryByRole('heading', { name: /Careers/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /Events/ })).not.toBeInTheDocument(); // empty groups are hidden
    expect(screen.getByRole('link', { name: /Biryani combo for two/ })).toHaveAttribute('href', '/offers/o1');
    expect(screen.queryByRole('link', { name: /Biryani stalls at the fair/ })).not.toBeInTheDocument();
    expect(document.querySelector('a[href^="/news"]')).toBeNull();
    const tabs = screen.getByRole('group', { name: 'Show results for' });
    expect(within(tabs).getByRole('button', { name: /All \(8\)/ })).toHaveAttribute('aria-pressed', 'true');
    expect(within(tabs).getByRole('button', { name: /Events & Ads \(0\)/ })).toBeInTheDocument();
    expect(within(tabs).queryByRole('button', { name: /Careers/ })).not.toBeInTheDocument();
    expect(calls.find((c) => c.path === '/search').query).toEqual({ q: 'biryani', type: 'all' });

    await user.click(screen.getByRole('button', { name: 'See all 7 businesses' }));
    await waitFor(() => expect(router.state.location.search).toBe('?q=biryani&type=business'));
    expect(await screen.findByText('Kirana page 1')).toBeInTheDocument();
    expect(screen.getByText('7 results')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Load more' }));
    expect(await screen.findByText('Kirana page 2')).toBeInTheDocument();
    expect(calls.filter((c) => c.path === '/search').at(-1).query).toMatchObject({ q: 'biryani', type: 'business', page: '2', limit: '20' });
  });

  it('a new search from the box updates the URL and keeps the tab', async () => {
    const { calls } = mockApi({ 'GET /search': () => allResults() });
    const { router } = renderApp('/search?q=biryani&type=offer');
    const user = userEvent.setup();
    const box = await screen.findByRole('searchbox');
    expect(box).toHaveValue('biryani');
    await user.clear(box);
    await user.type(box, 'tiffin{Enter}');
    await waitFor(() => expect(router.state.location.search).toBe('?q=tiffin&type=offer'));
    await waitFor(() => expect(calls.filter((c) => c.path === '/search').at(-1).query).toMatchObject({ q: 'tiffin', type: 'offer' }));
  });

  it('says when it shows close matches, and shows an empty state with tips', async () => {
    mockApi({ 'GET /search': () => allResults({ fuzzy: true }) });
    const { unmount } = renderApp('/search?q=biriyani');
    expect(await screen.findByText('No exact matches for “biriyani”. Showing close matches.')).toBeInTheDocument();
    unmount();
    mockApi({ 'GET /search': () => result({ fuzzy: true, counts: { business: 0, offer: 0, event: 0, news: 0, all: 0 }, groups: { business: [], offer: [], event: [], news: [] } }) });
    renderApp('/search?q=zzzz');
    expect(await screen.findByText('No results for “zzzz”')).toBeInTheDocument();
    expect(screen.getByText(/Check the spelling/)).toBeInTheDocument();
  });

  it('shows an error state with retry', async () => {
    let fail = true;
    mockApi({ 'GET /search': () => (fail ? { status: 500, body: { success: false, error: { code: 'INTERNAL_ERROR', message: 'x' } } } : allResults()) });
    renderApp('/search?q=biryani');
    const retry = await screen.findByRole('button', { name: 'Try again' });
    fail = false;
    await userEvent.setup().click(retry);
    expect(await screen.findByRole('heading', { name: 'Businesses (7)' })).toBeInTheDocument();
  });

  it('suggests businesses and categories while typing (FR-SRCH-3)', async () => {
    const { calls } = mockApi({
      'GET /search/suggest': () =>
        ok({ businesses: [{ id: 'b1', name: 'Ravi Tiffins', slug: 'ravi-tiffins', area: 'Hostels' }], categories: [{ id: 's1', name: { en: 'Tiffin Centres', te: null }, slug: 'tiffin-centres', parentId: 'm1' }] }),
    });
    renderApp('/search');
    const user = userEvent.setup();
    await user.type(await screen.findByRole('searchbox'), 'tiff');
    const list = await screen.findByRole('navigation', { name: 'Suggestions' });
    expect(within(list).getByRole('link', { name: /Ravi Tiffins/ })).toHaveAttribute('href', '/businesses/ravi-tiffins');
    expect(within(list).getByRole('link', { name: /Tiffin Centres/ })).toHaveAttribute('href', '/businesses?subcategoryId=s1');
    await waitFor(() => expect(calls.filter((c) => c.path === '/search/suggest').at(-1).query).toEqual({ q: 'tiff' }));
  });

  it('has no Near me or area chooser: no location, no distance sort, and a saved area is not sent', async () => {
    const getCurrentPosition = vi.fn();
    vi.stubGlobal('navigator', { ...navigator, geolocation: { getCurrentPosition } });
    window.localStorage.setItem('mt.area', JSON.stringify('Hostels'));
    const { calls } = mockApi({ 'GET /search': () => allResults() });
    renderApp('/search?q=biryani');
    await screen.findByRole('heading', { name: 'Businesses (7)' });
    expect(calls.filter((c) => c.path === '/search').at(-1).query).toEqual({ q: 'biryani', type: 'all' });
    expect(screen.queryByRole('button', { name: 'Near me' })).toBeNull();
    expect(screen.queryByRole('combobox', { name: 'Area' })).toBeNull();
    expect(screen.queryByLabelText('Sort results')).not.toBeInTheDocument();
    expect(getCurrentPosition).not.toHaveBeenCalled();
  });

  it('has Telugu labels', async () => {
    mockApi({ 'GET /search': () => allResults() });
    await i18n.changeLanguage('te');
    renderApp('/search?q=biryani');
    expect(await screen.findByRole('heading', { name: 'వ్యాపారాలు (7)' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /అన్నీ \(8\)/ })).toBeInTheDocument();
  });
});

describe('isSearchable (same rule as the server)', () => {
  it('needs one word of 2+ characters once punctuation is trimmed', async () => {
    const { isSearchable } = await import('./api.js');
    expect(isSearchable('pl')).toBe(true);
    expect(isSearchable('తె')).toBe(true);
    expect(isSearchable('c++')).toBe(false);
    expect(isSearchable('** &&')).toBe(false);
    expect(isSearchable('a plumber')).toBe(true);
    expect(isSearchable('   ')).toBe(false);
  });
});

describe('/search result keys', () => {
  // React reports duplicate keys through console.error ("Encountered two children with the same key").
  const keyWarnings = (spy) => spy.mock.calls.filter((args) => String(args[0]).includes('same key'));

  it('a business and an offer that share an id both show, with no duplicate-key warning', async () => {
    const errors = vi.spyOn(console, 'error');
    mockApi({
      'GET /search': () =>
        result({
          counts: { business: 1, offer: 1, event: 0, news: 0, all: 2 },
          groups: { business: [business({ id: 'x1', name: 'Shared Id Biryani' })], offer: [offer({ id: 'x1', title: 'Shared id combo' })], event: [], news: [] },
        }),
    });
    renderApp('/search?q=biryani');
    expect(await screen.findByRole('heading', { name: 'Businesses (1)' })).toBeInTheDocument();
    expect(screen.getByText('Shared Id Biryani')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Shared id combo/ })).toHaveAttribute('href', '/offers/x1');
    expect(keyWarnings(errors)).toEqual([]);
  });

  it('"Load more" never shows a record twice when a later page repeats it', async () => {
    const errors = vi.spyOn(console, 'error');
    mockApi({
      'GET /search': ({ query }) =>
        result(
          {
            type: 'business',
            counts: { business: 3, offer: 0, event: 0, news: 0, all: 3 },
            // Page 2 repeats b1 and b3 from page 1 (results shifted between the two requests).
            groups: {
              business:
                query.page === '1'
                  ? [business({ id: 'b1', name: 'Biryani Point' }), business({ id: 'b3', slug: 'b3', name: 'Kirana Store' })]
                  : [business({ id: 'b3', slug: 'b3', name: 'Kirana Store' }), business({ id: 'b1', name: 'Biryani Point' }), business({ id: 'b4', slug: 'b4', name: 'Tea Stall' })],
            },
          },
          { page: Number(query.page), limit: 20, total: 3, totalPages: 2, capped: false },
        ),
    });
    renderApp('/search?q=biryani&type=business');
    const user = userEvent.setup();
    expect(await screen.findByText('Kirana Store')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Load more' }));
    expect(await screen.findByText('Tea Stall')).toBeInTheDocument();
    // Each record once, in first-seen order.
    expect(screen.getAllByText(/^(Biryani Point|Kirana Store|Tea Stall)$/).map((el) => el.textContent)).toEqual(['Biryani Point', 'Kirana Store', 'Tea Stall']);
    expect(keyWarnings(errors)).toEqual([]);
  });
});
