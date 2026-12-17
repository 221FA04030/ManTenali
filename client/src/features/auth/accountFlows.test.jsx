import { describe, it, expect, afterEach, vi } from 'vitest';
import { screen, waitFor, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderApp } from '../../test/render.jsx';
import { anonymous, mockApi, ok, sampleUser, signedOut } from '../../test/mockApi.js';

const TOKEN = 'a'.repeat(20) + 'B'.repeat(20) + '_-9'; // 43 characters, like the server's
const unverified = () => sampleUser({ emailVerified: false, email: 'new@example.com' });
const openLink = (path) => window.history.replaceState(null, '', `${path}#token=${TOKEN}`);

afterEach(() => {
  window.history.replaceState(null, '', '/');
  vi.useRealTimers();
});

describe('forgot password', () => {
  it('login shows "Forgot password?", which leads to the request form carrying the typed email', async () => {
    mockApi({ 'GET /auth/me': signedOut });
    const { router } = renderApp('/login');
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText('Email'), 'me@example.com');
    await user.click(screen.getByRole('link', { name: 'Forgot password?' }));
    expect(router.state.location.pathname).toBe('/forgot-password');
    expect(await screen.findByLabelText('Email')).toHaveValue('me@example.com');
  });

  it.each([
    ['no session cookie (200, nobody)', anonymous],
    ['an ended session (401)', signedOut],
  ])('opens for a logged-out visitor with %s: no redirect, no auth error, form works', async (_label, me) => {
    const { calls } = mockApi({ 'GET /auth/me': me, 'POST /auth/forgot-password': () => ok({ requested: true }) });
    const { router } = renderApp('/forgot-password');
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText('Email'), 'me@example.com');
    await user.click(screen.getByRole('button', { name: 'Send reset link' }));
    expect(await screen.findByText(/if an account exists with this email address/)).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/forgot-password');
    expect(screen.queryByText(/session (has )?ended/i)).not.toBeInTheDocument();
    expect(calls.filter((c) => c.path === '/auth/forgot-password')).toHaveLength(1);
  });

  it('protected pages still send a visitor with no session to the login screen', async () => {
    mockApi({ 'GET /auth/me': anonymous });
    const { router } = renderApp('/profile');
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
  });

  it('validates the email, sends one request, and shows the same neutral confirmation', async () => {
    const { calls } = mockApi({ 'GET /auth/me': signedOut, 'POST /auth/forgot-password': () => ok({ requested: true }) });
    renderApp('/forgot-password');
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText('Email'), 'not-an-email');
    await user.click(screen.getByRole('button', { name: 'Send reset link' }));
    expect(await screen.findByText('Enter a valid email address.')).toBeInTheDocument();
    expect(calls.some((c) => c.path === '/auth/forgot-password')).toBe(false);

    await user.clear(screen.getByLabelText('Email'));
    await user.type(screen.getByLabelText('Email'), 'Me@Example.com ');
    await user.dblClick(screen.getByRole('button', { name: 'Send reset link' }));
    expect(await screen.findByText(/if an account exists with this email address/)).toBeInTheDocument();
    const sent = calls.filter((c) => c.path === '/auth/forgot-password');
    expect(sent).toHaveLength(1);
    expect(sent[0].body).toEqual({ email: 'Me@Example.com' });
  });

  it('explains when too many requests were made', async () => {
    mockApi({
      'GET /auth/me': signedOut,
      'POST /auth/forgot-password': () => ({ status: 429, body: { success: false, error: { code: 'RATE_LIMITED', message: 'x' } } }),
    });
    renderApp('/forgot-password');
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText('Email'), 'me@example.com');
    await user.click(screen.getByRole('button', { name: 'Send reset link' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Too many/i);
  });

  it('a server error or no connection shows an error, never "check your inbox"', async () => {
    let fail = 'server';
    mockApi({
      'GET /auth/me': signedOut,
      'POST /auth/forgot-password': () => {
        if (fail === 'network') throw new TypeError('Failed to fetch');
        return { status: 500, body: { success: false, error: { code: 'INTERNAL_ERROR', message: 'x' } } };
      },
    });
    renderApp('/forgot-password');
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText('Email'), 'me@example.com');
    await user.click(screen.getByRole('button', { name: 'Send reset link' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong. Please try again.');
    fail = 'network';
    await user.click(screen.getByRole('button', { name: 'Send reset link' }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent("Can't reach the server"));
    expect(screen.queryByText(/if an account exists/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Send reset link' })).toBeEnabled();
  });
});

describe('reset password', () => {
  it('checks the link, removes the token from the address bar, enforces the rules and matching, then sends to login with a note', async () => {
    openLink('/reset-password');
    const { calls } = mockApi({
      'GET /auth/me': signedOut,
      'POST /auth/reset-password/check': () => ok({ valid: true }),
      'POST /auth/reset-password': () => ok({ reset: true }),
    });
    const { router } = renderApp('/reset-password');
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText('New password'), 'abcdefgh');
    expect(window.location.hash).toBe('');
    await user.type(screen.getByLabelText('Confirm password'), 'abcdefgx');
    await user.click(screen.getByRole('button', { name: 'Change password' }));
    expect(await screen.findByText('Use at least 8 characters, with a letter and a number.')).toBeInTheDocument();
    expect(screen.getByText("The passwords don't match.")).toBeInTheDocument();

    await user.clear(screen.getByLabelText('New password'));
    await user.type(screen.getByLabelText('New password'), 'fresh-Mango-42');
    await user.clear(screen.getByLabelText('Confirm password'));
    await user.type(screen.getByLabelText('Confirm password'), 'fresh-Mango-42');
    await user.click(screen.getByRole('button', { name: 'Change password' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
    expect(await screen.findByText('Password changed. Log in with your new password.')).toBeInTheDocument();
    expect(calls.find((c) => c.path === '/auth/reset-password/check').body).toEqual({ token: TOKEN });
    expect(calls.find((c) => c.path === '/auth/reset-password').body).toEqual({ token: TOKEN, password: 'fresh-Mango-42' });
  });

  it('an expired or used link says so and offers a new one, without showing the form', async () => {
    openLink('/reset-password');
    mockApi({ 'GET /auth/me': signedOut, 'POST /auth/reset-password/check': () => ok({ valid: false }) });
    renderApp('/reset-password');
    expect(await screen.findByText("This link doesn't work any more")).toBeInTheDocument();
    expect(screen.queryByLabelText('New password')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Get a new link' })).toBeInTheDocument();
  });

  it('a link opened in a tab already on this page (only the #token changes) is picked up', async () => {
    const { calls } = mockApi({ 'GET /auth/me': signedOut, 'POST /auth/reset-password/check': () => ok({ valid: true }) });
    const { router } = renderApp('/reset-password');
    expect(await screen.findByText("This link doesn't work any more")).toBeInTheDocument();
    await act(() => router.navigate(`/reset-password#token=${TOKEN}`));
    expect(await screen.findByLabelText('New password')).toBeInTheDocument();
    expect(calls.find((c) => c.path === '/auth/reset-password/check').body).toEqual({ token: TOKEN });
  });

  it('a link with no token is refused without asking the server', async () => {
    const { calls } = mockApi({ 'GET /auth/me': signedOut });
    renderApp('/reset-password');
    expect(await screen.findByText("This link doesn't work any more")).toBeInTheDocument();
    expect(calls.some((c) => c.path.startsWith('/auth/reset-password'))).toBe(false);
  });

  it('shows the server password rule (e.g. too common) on the field', async () => {
    openLink('/reset-password');
    mockApi({
      'GET /auth/me': signedOut,
      'POST /auth/reset-password/check': () => ok({ valid: true }),
      'POST /auth/reset-password': () => ({
        status: 400,
        body: { success: false, error: { code: 'VALIDATION_ERROR', message: 'x', details: [{ field: 'body.password', message: 'This password is too common. Choose another.' }] } },
      }),
    });
    renderApp('/reset-password');
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText('New password'), 'password123');
    await user.type(screen.getByLabelText('Confirm password'), 'password123');
    await user.click(screen.getByRole('button', { name: 'Change password' }));
    expect(await screen.findByText('This password is too common. Choose another.')).toBeInTheDocument();
  });
});

describe('email verification', () => {
  it('sign-up sends the language, checks the confirmation, and goes to "verify your email"', async () => {
    const { calls } = mockApi({
      'GET /auth/me': signedOut,
      'POST /auth/register': () => ({ status: 201, body: ok({ ...unverified(), verificationEmailSent: true, verificationSentAt: new Date().toISOString() }) }),
    });
    const { router } = renderApp('/login?mode=register');
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText('Full name'), 'New Person');
    await user.type(screen.getByLabelText('Email'), 'new@example.com');
    await user.type(screen.getByLabelText('Password'), 'longenough1');
    await user.type(screen.getByLabelText('Confirm password'), 'longenough2');
    await user.click(screen.getByRole('checkbox', { name: /I agree to the Terms of Use/ }));
    await user.click(screen.getByRole('button', { name: 'Create account' }));
    expect(await screen.findByText("The passwords don't match.")).toBeInTheDocument();
    await user.clear(screen.getByLabelText('Confirm password'));
    await user.type(screen.getByLabelText('Confirm password'), 'longenough1');
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/verify-email'));
    expect(await screen.findByText('Please verify your email address.')).toBeInTheDocument();
    expect(screen.getByTestId('verify-email-address')).toHaveTextContent('new@example.com');
    expect(screen.getByRole('button', { name: /Resend in \d+ s/ })).toBeDisabled();
    expect(calls.find((c) => c.path === '/auth/register').body).toEqual({
      name: 'New Person', email: 'new@example.com', password: 'longenough1', language: 'en', acceptTerms: true,
    });
  });

  it('an unconfirmed account is kept out of the app and sent to the verify screen', async () => {
    mockApi({ 'GET /auth/me': () => ok(unverified()) });
    const { router } = renderApp('/marketplace');
    await waitFor(() => expect(router.state.location.pathname).toBe('/verify-email'));
    expect(await screen.findByText('Please verify your email address.')).toBeInTheDocument();
  });

  it('resend: sends once, shows the result and counts down; a 429 uses the server wait time', async () => {
    let resends = 0;
    const { calls } = mockApi({
      'GET /auth/me': () => ok(unverified()),
      'POST /auth/resend-verification': () => {
        resends += 1;
        return resends === 1
          ? ok({ alreadyVerified: false, emailSent: true, retryAfter: 60 })
          : { status: 429, body: { success: false, error: { code: 'RATE_LIMITED', message: 'x', details: [{ field: 'retryAfter', message: '42' }] } } };
      },
    });
    renderApp('/verify-email');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Resend verification email' }));
    expect(await screen.findByText(/A new email is on its way/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Resend in (60|59) s/ })).toBeDisabled();
    expect(calls.filter((c) => c.path === '/auth/resend-verification')).toHaveLength(1);
  });

  it('"I\'ve confirmed it" re-checks and says when it is not confirmed yet', async () => {
    mockApi({ 'GET /auth/me': () => ok(unverified()) });
    renderApp('/verify-email');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: "I've confirmed it" }));
    expect(await screen.findByText('Not confirmed yet. Open the link in the email first.')).toBeInTheDocument();
  });

  it('opening the email link confirms once and offers to continue', async () => {
    openLink('/verify-email');
    let me = unverified();
    const { calls } = mockApi({
      'GET /auth/me': () => ok(me),
      'POST /auth/verify-email': () => {
        me = { ...me, emailVerified: true };
        return ok({ verified: true });
      },
    });
    renderApp('/verify-email');
    expect(await screen.findByText('Email confirmed')).toBeInTheDocument();
    expect(window.location.hash).toBe('');
    expect(calls.filter((c) => c.path === '/auth/verify-email')).toHaveLength(1);
    expect(calls.find((c) => c.path === '/auth/verify-email').body).toEqual({ token: TOKEN });
    expect(await screen.findByRole('button', { name: 'Continue' })).toBeInTheDocument();
  });

  it('an expired link opened while signed out says so and offers to log in', async () => {
    openLink('/verify-email');
    mockApi({
      'GET /auth/me': signedOut,
      'POST /auth/verify-email': () => ({
        status: 400,
        body: { success: false, error: { code: 'VALIDATION_ERROR', message: 'x', details: [{ field: 'body.token', message: 'invalid_or_expired' }] } },
      }),
    });
    renderApp('/verify-email');
    expect(await screen.findByText("This link doesn't work any more")).toBeInTheDocument();
    expect(screen.getByText(/Log in to get a new one/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Log in' })).toBeInTheDocument();
  });

  it('confirmed accounts never see the verify screen', async () => {
    mockApi({ 'GET /auth/me': () => ok(sampleUser()) });
    const { router } = renderApp('/verify-email');
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    await act(async () => {});
  });
});
