import { describe, it, expect } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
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
    expect(screen.getByRole('link', { name: /^Campus news/ })).toHaveAttribute('href', '/news');
    expect(screen.getByRole('link', { name: /^Events/ })).toHaveAttribute('href', '/events');
    expect(screen.getByRole('link', { name: /Community/ })).toHaveAttribute('href', '/community');
    await waitFor(() => expect(screen.getByRole('link', { name: /^Health/ })).toHaveAttribute('href', '/businesses?categoryId=c-health'));
    expect(screen.getByRole('link', { name: /^Academics/ })).toHaveAttribute('href', '/businesses?categoryId=c-edu');

    // ManaVignan: opportunities and announcements are news types; the town-only sections are gone.
    expect(screen.getByRole('link', { name: /Opportunities/ })).toHaveAttribute('href', '/news?type=opportunity');
    expect(screen.getByRole('link', { name: /Announcements/ })).toHaveAttribute('href', '/news?type=announcement');
    for (const name of ['Transport', 'Public Services', 'Real Estate']) expect(screen.queryByText(name)).toBeNull();
    expect(screen.queryByText('Coming soon')).toBeNull();
  });

  it('the old /explore address still works', async () => {
    const { router } = renderApp('/explore');
    await waitFor(() => expect(router.state.location.pathname).toBe('/discover'));
  });
});
