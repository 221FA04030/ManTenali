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
    expect(screen.getByRole('link', { name: 'Lost & found' })).toHaveAttribute('href', '/community?kind=lostfound');
  });

  it('is on Discover', async () => {
    renderApp('/discover');
    expect(await screen.findByRole('link', { name: /^Campus guide/ })).toHaveAttribute('href', '/campus');
    expect(screen.getByRole('link', { name: /^Lost & found/ })).toHaveAttribute('href', '/community?kind=lostfound');
    expect(screen.getByRole('link', { name: /^Study corner/ })).toHaveAttribute('href', '/community?kind=study');
  });
});

describe('Lost & found and Study corner (community kinds)', () => {
  const page = (data) => ok(data, { page: 1, limit: 20, total: data.length, totalPages: 1 });
  it('filters the feed by the kind in the address and opens the form on that kind', async () => {
    const { calls } = mockApi({ 'GET /posts': () => page([]) });
    renderApp('/community?kind=lostfound');
    expect(await screen.findByRole('button', { name: /Lost & found/, pressed: true })).toBeInTheDocument();
    await waitFor(() => expect(calls.some((c) => c.path === '/posts' && c.query?.kind === 'lostfound')).toBe(true));
    expect(screen.getByRole('button', { name: /Study corner/ })).toBeInTheDocument();
  });

  it('a new post can start as lost & found', async () => {
    renderApp('/community/new?kind=lostfound');
    expect(await screen.findByRole('radio', { name: 'Lost & found' })).toBeChecked();
    expect(screen.getByText(/Never post phone numbers or ID numbers/)).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('radio', { name: 'Study' }));
    expect(screen.getByRole('radio', { name: 'Study' })).toBeChecked();
  });
});
