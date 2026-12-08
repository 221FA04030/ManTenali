import { describe, it, expect } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderApp } from '../../test/render.jsx';
import { mockApi, ok } from '../../test/mockApi.js';

describe('Campus guide', () => {
  it('says it is independent, links every section to its official source, and offers real contacts', async () => {
    renderApp('/campus');
    expect(await screen.findByRole('heading', { level: 1, name: 'Campus guide' })).toBeInTheDocument();
    expect(screen.getByRole('note')).toHaveTextContent(/independent student community app; it is not run by, affiliated with or endorsed by Vignan/);
    for (const name of ['Hostels', 'Transport', 'Library', 'Health care', 'Sports', 'Student life', 'Festivals', 'Campus facilities', 'Student support', 'Schools']) {
      const section = screen.getByRole('region', { name });
      expect(within(section).getByRole('link', { name: /^Source: vignan\.ac\.in/ }).getAttribute('href')).toMatch(/^https:\/\/vignan\.ac\.in\//);
    }
    expect(within(screen.getByRole('region', { name: 'Transport' })).getByText(/Guntur, Tenali, Vijayawada/)).toBeInTheDocument();
    const contacts = screen.getByRole('region', { name: 'Important contacts' });
    expect(within(contacts).getByRole('link', { name: /University office/ })).toHaveAttribute('href', 'tel:+918632344700');
    expect(within(contacts).getByRole('link', { name: /Anti-Ragging Cell/ })).toHaveAttribute('href', 'mailto:arc@vignan.ac.in');
    expect(within(contacts).getByRole('link', { name: /Emergency/ })).toHaveAttribute('href', 'tel:112');
    // Lost & Found and Study Corner were removed: the guide points to the Community instead.
    expect(within(screen.getByRole('main')).getByRole('link', { name: 'Community' })).toHaveAttribute('href', '/community');
    expect(screen.queryByRole('link', { name: /Lost & found|Study corner/ })).toBeNull();
  });

  it('is on Discover', async () => {
    renderApp('/discover');
    expect(await screen.findByRole('link', { name: /^Campus guide/ })).toHaveAttribute('href', '/campus');
    expect(screen.queryByRole('link', { name: /^(Lost & found|Study corner)/ })).toBeNull();
  });
});

describe('Lost & found and Study corner were removed (community kinds)', () => {
  const page = (data) => ok(data, { page: 1, limit: 20, total: data.length, totalPages: 1 });
  it('the feed offers only the remaining kinds; an old ?kind=lostfound link shows the whole feed', async () => {
    const { calls } = mockApi({ 'GET /posts': () => page([]) });
    renderApp('/community?kind=lostfound');
    const kinds = await screen.findByRole('group', { name: 'Type of post' });
    expect(within(kinds).getAllByRole('button').map((b) => b.textContent.trim())).toEqual(['All', 'Recommendations', 'Questions', 'Campus updates']);
    expect(within(kinds).getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'true');
    await waitFor(() => expect(calls.some((c) => c.path === '/posts')).toBe(true));
    expect(calls.filter((c) => c.path === '/posts').every((c) => !c.query?.kind)).toBe(true);
  });

  it('a new post offers only the remaining kinds, even from an old ?kind=lostfound link', async () => {
    renderApp('/community/new?kind=lostfound');
    expect(await screen.findByRole('radio', { name: 'Recommendation' })).toBeChecked();
    expect(screen.getAllByRole('radio').map((r) => r.value)).toEqual(['recommendation', 'question', 'update']);
    expect(screen.queryByRole('radio', { name: /Lost & found|Study/ })).toBeNull();
    await userEvent.setup().click(screen.getByRole('radio', { name: 'Question' }));
    expect(screen.getByRole('radio', { name: 'Question' })).toBeChecked();
  });
});
