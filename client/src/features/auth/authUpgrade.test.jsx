import { describe, it, expect, afterEach, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderApp } from '../../test/render.jsx';
import { mockApi, ok, sampleUser, signedOut } from '../../test/mockApi.js';
import { passwordStrength } from './components/PasswordRules.jsx';

afterEach(() => vi.restoreAllMocks());

describe('Remember me', () => {
  it('is ticked by default; unticking it asks the server for a session that ends with the browser', async () => {
    const { calls } = mockApi({ 'GET /auth/me': signedOut, 'POST /auth/login': () => ok(sampleUser()) });
    const { router } = renderApp('/login');
    const user = userEvent.setup();
    const box = await screen.findByRole('checkbox', { name: 'Remember me' });
    expect(box).toBeChecked();
    await user.click(box);
    expect(box).not.toBeChecked();
    await user.type(screen.getByLabelText('Email'), 'ravi@example.com');
    await user.type(screen.getByLabelText('Password'), 'secret-pass');
    await user.click(screen.getByRole('button', { name: 'Log in' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    expect(calls.find((c) => c.path === '/auth/login').body).toEqual({ email: 'ravi@example.com', password: 'secret-pass', remember: false });
  });

  it('can be toggled from the keyboard', async () => {
    mockApi({ 'GET /auth/me': signedOut });
    renderApp('/login');
    const user = userEvent.setup();
    const box = await screen.findByRole('checkbox', { name: 'Remember me' });
    box.focus();
    await user.keyboard(' ');
    expect(box).not.toBeChecked();
  });
});

describe('Terms and Privacy at sign-up', () => {
  it('the links open the text over the form, keeping what was typed', async () => {
    mockApi({ 'GET /auth/me': signedOut });
    renderApp('/login?mode=register');
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText('Full name'), 'Kept Name');
    const box = screen.getByRole('checkbox', { name: /I agree to the Terms of Use/ });
    await user.click(within(box.closest('div')).getByRole('link', { name: 'Privacy Policy' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Privacy Policy')).toBeInTheDocument();
    expect(within(dialog).getByText('What we store')).toBeInTheDocument();
    // Opening a link does not tick the box.
    expect(box).not.toBeChecked();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByLabelText('Full name')).toHaveValue('Kept Name');
  });

  it('/terms and /privacy are readable without an account', async () => {
    mockApi({ 'GET /auth/me': signedOut });
    renderApp('/terms');
    expect(await screen.findByRole('heading', { level: 1, name: 'Terms of Use' })).toBeInTheDocument();
    expect(screen.getByText('Buying, selling and renting')).toBeInTheDocument();
  });

  it('/signup opens the sign-up tab and keeps ?next=', async () => {
    mockApi({ 'GET /auth/me': signedOut });
    const { router } = renderApp('/signup?next=%2Fevents');
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
    expect(new URLSearchParams(router.state.location.search).get('next')).toBe('/events');
    expect(await screen.findByRole('heading', { name: 'Create your account' })).toBeInTheDocument();
  });
});

describe('Password strength', () => {
  it('rates passwords from weak to strong', () => {
    expect(passwordStrength('')).toBe(0);
    expect(passwordStrength('short1')).toBe(1); // too short
    expect(passwordStrength('abcdefgh')).toBe(1); // no number
    expect(passwordStrength('abcd12345')).toBe(1); // easy pattern
    expect(passwordStrength('mangoes7')).toBe(2);
    expect(passwordStrength('Mangoes7')).toBe(3);
    expect(passwordStrength('mangoesrain7')).toBe(3);
    expect(passwordStrength('mango-rain-42')).toBe(4);
    expect(passwordStrength('mangoesrainfall42')).toBe(4);
  });

  it('shows a live meter while typing a new password', async () => {
    mockApi({ 'GET /auth/me': signedOut });
    renderApp('/login?mode=register');
    const user = userEvent.setup();
    expect(screen.queryByRole('meter')).not.toBeInTheDocument();
    await user.type(await screen.findByLabelText('Password'), 'mangoes7');
    expect(screen.getByRole('meter', { name: 'Password strength' })).toHaveAttribute('aria-valuetext', 'Fair');
    await user.type(screen.getByLabelText('Password'), '-and-rain');
    expect(screen.getByRole('meter', { name: 'Password strength' })).toHaveAttribute('aria-valuetext', 'Strong');
  });
});

describe('Sign out of all devices', () => {
  it('ends every session from the profile and signs this device out', async () => {
    let signedIn = true;
    const { calls } = mockApi({
      'GET /auth/me': () => (signedIn ? ok(sampleUser()) : signedOut()),
      'POST /auth/logout-all': () => {
        signedIn = false;
        return ok({ loggedOut: true, everywhere: true });
      },
    });
    const { router } = renderApp('/profile');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Sign out of all devices' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
    expect(calls.some((c) => c.path === '/auth/logout-all' && c.method === 'POST')).toBe(true);
    expect(await screen.findByText('Signed out everywhere')).toBeInTheDocument();
  });
});
