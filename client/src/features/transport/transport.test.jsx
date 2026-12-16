import { describe, it, expect } from 'vitest';
import { screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderApp } from '../../test/render.jsx';
import { mockApi } from '../../test/mockApi.js';
import { WIMB_URL, wimbEmbedUrl } from './transport.js';

describe('Campus Transport', () => {
  it('shows Where Is My Bus as an option, with no error or retry state', async () => {
    mockApi({});
    renderApp('/transport');
    expect(await screen.findByRole('heading', { level: 1, name: 'Campus Transport' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Where Is My Bus/ })).toHaveAttribute('href', '/transport/where-is-my-bus');
    expect(screen.queryByRole('button', { name: /try again/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/isn't available|temporarily unavailable|Driving a college bus/i)).not.toBeInTheDocument();
  });

  it('opens the Where Is My Bus tracking app inside Mana Vignan', async () => {
    const user = userEvent.setup();
    mockApi({});
    renderApp('/transport');
    await user.click(await screen.findByRole('link', { name: /Where Is My Bus/ }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Where Is My Bus' })).toBeInTheDocument();
    const frame = screen.getByTitle('Where Is My Bus live bus tracking');
    expect(frame.tagName).toBe('IFRAME');
    const src = new URL(frame.getAttribute('src'));
    expect(src.origin).toBe(WIMB_URL);
    expect(src.searchParams.get('embed')).toBe('mana-vignan');
    expect(src.searchParams.get('lang')).toBe('en');
    // It may not navigate Mana Vignan away or open pop-ups; location is allowed for "near me".
    expect(frame.getAttribute('sandbox')).toBe('allow-scripts allow-same-origin allow-forms');
    expect(frame).toHaveAttribute('allow', 'geolocation');
    // A skeleton until the tracking app has loaded.
    expect(screen.getByLabelText('Loading Where Is My Bus')).toBeInTheDocument();
    fireEvent.load(frame);
    expect(screen.queryByLabelText('Loading Where Is My Bus')).not.toBeInTheDocument();
    // Mana Vignan's own bottom navigation stays.
    expect(screen.getAllByRole('navigation').length).toBeGreaterThan(0);
  });

  it('builds the embed address in the app language', () => {
    expect(wimbEmbedUrl('te')).toBe(`${WIMB_URL}/?embed=mana-vignan&lang=te`);
    expect(wimbEmbedUrl('en-IN')).toBe(`${WIMB_URL}/?embed=mana-vignan&lang=en`);
  });
});
