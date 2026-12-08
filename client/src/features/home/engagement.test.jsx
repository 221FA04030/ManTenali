import { describe, it, expect } from 'vitest';
import { screen, within, waitFor } from '@testing-library/react';
import { renderApp } from '../../test/render.jsx';
import { mockApi, ok } from '../../test/mockApi.js';
import { ENGAGEMENT, HOME_FEATURES } from '../../config/features.js';
import { rankFeatures } from './engagement/scoring.js';

const tileNames = (grid) => within(grid).getAllByRole('link').map((a) => a.textContent);

describe('Home shortcuts ranked by use (this device)', () => {
  it('the most used features come first; everything else stays under More', async () => {
    const now = new Date().toISOString();
    window.localStorage.setItem(
      'mt.engagement.user.u1',
      // healthMedical: saved before Health was removed; it is ignored.
      JSON.stringify({ features: { healthMedical: { score: 90, updatedAt: now, lastSession: 'old' }, educationCat: { score: 40, updatedAt: now, lastSession: 'old' }, offers: { score: 20, updatedAt: now, lastSession: 'old' } } }),
    );
    renderApp('/');
    const grid = await screen.findByRole('region', { name: 'Browse categories' });
    await waitFor(() => expect(tileNames(grid).slice(0, 2)).toEqual(['Academics', 'Student offers']));
    expect(tileNames(grid)).not.toContain('Health'); // feature removed
    expect(tileNames(grid)).toHaveLength(7); // plus the More cell
    expect(tileNames(grid)).toContain('Campus services'); // seven features: all of them fit on Home
    expect(tileNames(grid)).not.toContain('Businesses'); // feature removed
  });

  it('counts visits to a feature on this device, without any extra API call', async () => {
    const { calls } = mockApi({ 'GET /offers': () => ok([], { page: 1, limit: 20, total: 0, totalPages: 0 }) });
    renderApp('/offers');
    await waitFor(() => expect(JSON.parse(window.localStorage.getItem('mt.engagement.user.u1'))?.features?.offers?.score).toBeGreaterThan(0));
    expect(calls.some((c) => c.path.includes('engagement'))).toBe(false);
  });

  it('one tap does not reshuffle: the default order is a small head start', () => {
    const now = Date.now();
    const features = { marketplace: { score: ENGAGEMENT.weights.open, updatedAt: new Date(now).toISOString(), lastSession: 's' } };
    const order = rankFeatures(HOME_FEATURES, features, now, ENGAGEMENT);
    expect(order[0]).toBe('events');
    expect(order.indexOf('marketplace')).toBeLessThan(ENGAGEMENT.visibleCount);
    expect(order).not.toContain('businesses');
    expect(order).not.toContain('community'); // a bottom-navigation tab now
    // Neighbours too: one open of the second shortcut does not lift it above the first.
    expect(order.slice(0, 2)).toEqual(['events', 'marketplace']);
    expect(ENGAGEMENT.defaultHeadStart / HOME_FEATURES.length).toBeGreaterThan(ENGAGEMENT.weights.open);
  });
});
