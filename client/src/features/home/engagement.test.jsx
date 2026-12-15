import { describe, it, expect } from 'vitest';
import { screen, within, waitFor } from '@testing-library/react';
import { renderApp } from '../../test/render.jsx';
import { mockApi } from '../../test/mockApi.js';
import { ENGAGEMENT, HOME_FEATURES } from '../../config/features.js';
import { rankFeatures } from './engagement/scoring.js';

const tileNames = (grid) => within(grid).getAllByRole('link').map((a) => a.textContent);

describe('Home shortcuts ranked by use (this device)', () => {
  it('the most used features come first; everything else stays under More', async () => {
    const now = new Date().toISOString();
    window.localStorage.setItem(
      'mt.engagement.user.u1',
      // healthMedical: saved before Health was removed; it is ignored.
      JSON.stringify({ features: { healthMedical: { score: 90, updatedAt: now, lastSession: 'old' }, educationCat: { score: 40, updatedAt: now, lastSession: 'old' }, vehicleRentals: { score: 20, updatedAt: now, lastSession: 'old' } } }),
    );
    renderApp('/');
    const grid = await screen.findByRole('region', { name: 'Browse categories' });
    await waitFor(() => expect(tileNames(grid).slice(0, 2)).toEqual(['Academics', 'Rentals']));
    expect(tileNames(grid)).not.toContain('Health'); // feature removed
    expect(tileNames(grid)).toHaveLength(7); // plus the More cell
    expect(tileNames(grid)).toContain('Campus Transport'); // the default order follows the used ones
    expect(tileNames(grid)).not.toContain('Campus services'); // eight features: the last one is under More
    expect(tileNames(grid)).not.toContain('Businesses'); // feature removed
  });

  it('counts visits to a feature on this device, without any extra API call', async () => {
    const { calls } = mockApi();
    renderApp('/vehicle-rentals');
    await waitFor(() => expect(JSON.parse(window.localStorage.getItem('mt.engagement.user.u1'))?.features?.vehicleRentals?.score).toBeGreaterThan(0));
    expect(calls.some((c) => c.path.includes('engagement'))).toBe(false);
  });

  it('one tap does not reshuffle: the default order is a small head start', () => {
    const now = Date.now();
    const features = { marketplace: { score: ENGAGEMENT.weights.open, updatedAt: new Date(now).toISOString(), lastSession: 's' } };
    const order = rankFeatures(HOME_FEATURES, features, now, ENGAGEMENT);
    expect(order[0]).toBe('campusTransport'); // Campus Transport first, then Rentals, then Marketplace
    expect(order.indexOf('marketplace')).toBeLessThan(ENGAGEMENT.visibleCount);
    expect(order).not.toContain('businesses');
    expect(order).not.toContain('community'); // a bottom-navigation tab now
    // Neighbours too: one open of the second shortcut does not lift it above the first.
    expect(order.slice(1, 3)).toEqual(['vehicleRentals', 'marketplace']);
    expect(ENGAGEMENT.defaultHeadStart / HOME_FEATURES.length).toBeGreaterThan(ENGAGEMENT.weights.open);
  });
});
