import { describe, it, expect } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import { renderApp } from '../../test/render.jsx';
import { mockApi, ok } from '../../test/mockApi.js';

describe('Discover screen', () => {
  it('links Phase 1 sections and real categories, and dims later-phase sections', async () => {
    mockApi({
      'GET /categories': () =>
        ok([
          { id: 'c-health', slug: 'health-medical', parentId: null, name: { en: 'Health & Medical', te: null } },
          { id: 'c-edu', slug: 'education', parentId: null, name: { en: 'Education', te: null } },
        ]),
    });
    renderApp('/discover');
    expect(await screen.findByRole('heading', { name: 'Discover Vignan' })).toBeInTheDocument();

    // The Business and Food features were removed: no Discover rows for them.
    expect(screen.queryByRole('link', { name: /Local Shops & Businesses/ })).toBeNull();
    expect(screen.queryByRole('link', { name: /Food & Restaurants/ })).toBeNull();
    expect(screen.getByRole('link', { name: /^Classifieds/ })).toHaveAttribute('href', '/marketplace');
    expect(screen.getByRole('link', { name: /^Student offers/ })).toHaveAttribute('href', '/offers');
    expect(screen.getByRole('link', { name: /^Events/ })).toHaveAttribute('href', '/events');
    expect(within(screen.getByRole('main')).getByRole('link', { name: /Community/ })).toHaveAttribute('href', '/community');
    await waitFor(() => expect(screen.getByRole('link', { name: /^Academics/ })).toHaveAttribute('href', '/businesses?categoryId=c-edu'));

    // Careers (Opportunities) and the Campus Guide were removed (Dec 2026); the town-only sections are gone.
    expect(screen.queryByRole('link', { name: /Opportunities|Campus guide/ })).toBeNull();
    expect(document.querySelector('main a[href^="/news"], main a[href^="/campus"]')).toBeNull();
    // Campus News, Notices, Lost & Found, Study Corner and Health were removed.
    for (const name of [/^Campus news/, /^Announcements/, /^Lost & found/, /^Study corner/, /^Health/]) expect(screen.queryByRole('link', { name })).toBeNull();
    expect(within(screen.getByRole('main')).getAllByRole('link').filter((a) => /^\/(news|community|campus|events|marketplace|offers|businesses)/.test(a.getAttribute('href') ?? ''))).toHaveLength(5);
    for (const name of ['Transport', 'Public Services', 'Real Estate']) expect(screen.queryByText(name)).toBeNull();
    expect(screen.queryByText('Coming soon')).toBeNull();
  });

  it('the old /explore address still works', async () => {
    const { router } = renderApp('/explore');
    await waitFor(() => expect(router.state.location.pathname).toBe('/discover'));
  });
});
