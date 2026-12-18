import { describe, it, expect, afterEach, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderApp } from '../../test/render.jsx';
import { mockApi, ok, sampleUser, signedOut } from '../../test/mockApi.js';
import { safeNext } from './pages/LoginPage.jsx';

afterEach(() => vi.restoreAllMocks());

describe('safeNext', () => {
  it('only allows same-app relative paths', () => {
    expect(safeNext('/events')).toBe('/events');
    expect(safeNext('//evil.com')).toBe('/');
    expect(safeNext('https://evil.com')).toBe('/');
    expect(safeNext('/\\evil.com')).toBe('/');
    expect(safeNext(null)).toBe('/');
    expect(safeNext('/login?next=%2F')).toBe('/');
  });
});

describe('login and profile', () => {
  it('redirects anonymous users from /profile to login, then back after logging in', async () => {
    const { calls } = mockApi({
      'GET /auth/me': signedOut,
      'POST /auth/login': ({ body }) =>
        body.password === 'secret-pass' ? ok(sampleUser()) : { status: 401, body: { success: false, error: { code: 'UNAUTHENTICATED', message: 'x' } } },
    });
    const { router } = renderApp('/profile');
    const user = userEvent.setup();

    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
    expect(router.state.location.search).toBe('?next=%2Fprofile');

    await user.type(await screen.findByLabelText('Email'), 'ravi@example.com');
    await user.type(screen.getByLabelText('Password'), 'wrong');
    await user.click(screen.getByRole('button', { name: 'Log in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Email or password is incorrect.');

    await user.clear(screen.getByLabelText('Password'));
    await user.type(screen.getByLabelText('Password'), 'secret-pass');
    await user.click(screen.getByRole('button', { name: 'Log in' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/profile'));
    expect(await screen.findByDisplayValue('Ravi Kumar')).toBeInTheDocument();
    const loginCall = calls.find((c) => c.path === '/auth/login' && c.body.password === 'secret-pass');
    expect(loginCall.body).toEqual({ email: 'ravi@example.com', password: 'secret-pass', remember: true });
  });

  it('validates the sign-up form before calling the API', async () => {
    const { calls } = mockApi({ 'GET /auth/me': signedOut });
    renderApp('/login?mode=register');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Create account' }));
    expect(await screen.findByText('Name must be 2 to 80 characters.')).toBeInTheDocument();
    expect(screen.getByText('Enter a valid email address.')).toBeInTheDocument();
    expect(screen.getByText('Use at least 8 characters, with a letter and a number.')).toBeInTheDocument();
    expect(screen.getByText('Please accept the Terms of Use and Privacy Policy to continue.')).toBeInTheDocument();
    expect(calls.some((c) => c.path === '/auth/register')).toBe(false);
  });

  it('shows server field errors on sign-up (duplicate email)', async () => {
    mockApi({
      'GET /auth/me': signedOut,
      'POST /auth/register': () => ({
        status: 409,
        body: { success: false, error: { code: 'CONFLICT', message: 'dup', details: [{ field: 'body.email', message: 'Email already registered' }] } },
      }),
    });
    renderApp('/login?mode=register');
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText('Full name'), 'Ravi');
    await user.type(screen.getByLabelText('Email'), 'ravi@example.com');
    await user.type(screen.getByLabelText('Password'), 'longenough1');
    await user.type(screen.getByLabelText('Confirm password'), 'longenough1');
    await user.click(screen.getByRole('checkbox', { name: /I agree to the Terms of Use/ }));
    await user.click(screen.getByRole('button', { name: 'Create account' }));
    expect(await screen.findByText('Email already registered')).toBeInTheDocument();
  });

  it('a sleeping server: sign-in waits on /health (says so), then is sent once more and signs in', async () => {
    let logins = 0;
    let healthChecks = 0;
    const { calls } = mockApi({
      'GET /auth/me': signedOut,
      'POST /auth/login': () => (++logins === 1 ? { status: 502, body: null } : ok(sampleUser())),
      'GET /health': () => (++healthChecks === 1 ? { status: 503, body: null } : ok({ status: 'ok' })),
    });
    const { router } = renderApp('/login');
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText('Email'), 'ravi@example.com');
    await user.type(screen.getByLabelText('Password'), 'secret-pass');
    await user.click(screen.getByRole('button', { name: 'Log in' }));
    expect(await screen.findByText(/starting the server/i, {}, { timeout: 8000 })).toBeInTheDocument();
    await waitFor(() => expect(router.state.location.pathname).toBe('/'), { timeout: 8000 });
    // Only the side-effect-free health check is repeated; the sign-in itself is sent twice at most.
    expect(calls.filter((c) => c.path === '/auth/login')).toHaveLength(2);
    expect(healthChecks).toBe(2);
  }, 15000);

  it('a blocked account or a rate limit is answered once, without waiting or resending', async () => {
    for (const [status, code] of [[403, 'FORBIDDEN'], [429, 'RATE_LIMITED']]) {
      const { calls } = mockApi({
        'GET /auth/me': signedOut,
        'POST /auth/login': () => ({ status, body: { success: false, error: { code, message: 'x' } } }),
      });
      const { unmount } = renderApp('/login');
      const user = userEvent.setup();
      await user.type(await screen.findByLabelText('Email'), 'ravi@example.com');
      await user.type(screen.getByLabelText('Password'), 'secret-pass');
      await user.click(screen.getByRole('button', { name: 'Log in' }));
      expect(await screen.findByRole('alert')).toBeInTheDocument();
      expect(calls.filter((c) => c.path === '/auth/login')).toHaveLength(1);
      expect(calls.some((c) => c.path === '/health')).toBe(false);
      unmount();
      vi.restoreAllMocks();
    }
  });

  it('a wrong password is sent once, never retried', async () => {
    const { calls } = mockApi({
      'GET /auth/me': signedOut,
      'POST /auth/login': () => ({ status: 401, body: { success: false, error: { code: 'UNAUTHENTICATED', message: 'x' } } }),
    });
    renderApp('/login');
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText('Email'), 'ravi@example.com');
    await user.type(screen.getByLabelText('Password'), 'wrong-pass1');
    await user.click(screen.getByRole('button', { name: 'Log in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Email or password is incorrect.');
    expect(calls.filter((c) => c.path === '/auth/login')).toHaveLength(1);
  });

  it('sign-up is not sent again when the server is waking (the account may already exist)', async () => {
    const { calls } = mockApi({ 'GET /auth/me': signedOut, 'POST /auth/register': () => ({ status: 503, body: null }) });
    renderApp('/login?mode=register');
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText('Full name'), 'Ravi Kumar');
    await user.type(screen.getByLabelText('Email'), 'ravi@example.com');
    await user.type(screen.getByLabelText('Password'), 'longenough1');
    await user.type(screen.getByLabelText('Confirm password'), 'longenough1');
    await user.click(screen.getByRole('checkbox', { name: /I agree to the Terms of Use/ }));
    await user.click(screen.getByRole('button', { name: 'Create account' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(calls.filter((c) => c.path === '/auth/register')).toHaveLength(1);
  });

  it('tells a blocked account why it cannot sign in', async () => {
    mockApi({
      'GET /auth/me': signedOut,
      'POST /auth/login': () => ({ status: 403, body: { success: false, error: { code: 'FORBIDDEN', message: 'This account has been blocked.' } } }),
    });
    renderApp('/login');
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText('Email'), 'blocked@example.com');
    await user.type(screen.getByLabelText('Password'), 'longenough1');
    await user.click(screen.getByRole('button', { name: 'Log in' }));
    expect(await screen.findByText("This account has been blocked, so it can't sign in.")).toBeInTheDocument();
  });

  it('updates the profile and switches language from the saved preference', async () => {
    const { calls } = mockApi({
      'GET /auth/me': () => ok(sampleUser()),
      'PATCH /users/me': ({ body }) => ok(sampleUser({ ...body })),
    });
    renderApp('/profile');
    const user = userEvent.setup();
    const name = await screen.findByLabelText('Full name');
    await user.clear(name);
    await user.type(name, 'Ravi K');
    await user.selectOptions(screen.getByLabelText('Preferred area'), 'On campus');
    await user.selectOptions(screen.getByLabelText('Language'), 'te');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(calls.some((c) => c.method === 'PATCH')).toBe(true));
    expect(calls.find((c) => c.method === 'PATCH').body).toEqual({ name: 'Ravi K', preferredArea: 'On campus', language: 'te' });
    expect(await screen.findByText('ప్రొఫైల్ ఫోటో')).toBeInTheDocument();
  });

  it('shows a forbidden screen to non-admins on /admin', async () => {
    mockApi({ 'GET /auth/me': () => ok(sampleUser()) });
    renderApp('/admin');
    expect(await screen.findAllByText('Not allowed')).not.toHaveLength(0);
  });

  it('logs out from the profile', async () => {
    window.localStorage.setItem('mt.cache.home.{}', JSON.stringify({ v: 1, at: Date.now(), data: { community: [] } }));
    const { calls } = mockApi({
      'GET /auth/me': () => ok(sampleUser()),
      'POST /auth/logout': () => ok({ loggedOut: true }),
    });
    const { router } = renderApp('/profile');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Log out' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
    expect(calls.some((c) => c.path === '/auth/logout')).toBe(true);
    expect(await screen.findByText('Logged out')).toBeInTheDocument();
    // Saved first-screen copies (which can include this person's likes) are gone.
    expect(Object.keys(window.localStorage).filter((k) => k.startsWith('mt.cache.'))).toEqual([]);
  });

  it('stays logged in with an error toast when logging out fails (offline)', async () => {
    mockApi({
      'GET /auth/me': () => ok(sampleUser()),
      'POST /auth/logout': () => ({ status: 503, body: { success: false, error: { code: 'SERVICE_UNAVAILABLE', message: 'down' } } }),
    });
    const { router } = renderApp('/profile');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Log out' }));
    await waitFor(() => expect(document.querySelector('[data-toast-type="error"]')).not.toBeNull());
    expect(screen.queryByText('Logged out')).toBeNull();
    expect(router.state.location.pathname).toBe('/profile');
    expect(screen.getByRole('button', { name: 'Log out' })).toBeInTheDocument();
  });
});

describe('session check failures are not a logout', () => {
  it('a server error on GET /auth/me shows Retry (not the login screen), and Retry restores the session', async () => {
    let down = true;
    mockApi({
      'GET /auth/me': () => (down ? { status: 500, body: { success: false, error: { code: 'INTERNAL_ERROR', message: 'broken' } } } : ok(sampleUser())),
    });
    renderApp('/profile');
    const retry = await screen.findByRole('button', { name: /retry|try again/i }, { timeout: 8000 });
    expect(screen.queryByRole('heading', { name: /log in/i })).toBeNull();
    down = false;
    await userEvent.setup().click(retry);
    expect(await screen.findByText(sampleUser().name)).toBeInTheDocument();
  }, 15000);

  it('a server that is still waking up (503) is asked again by itself, says so, and the session comes back', async () => {
    let calls = 0;
    mockApi({
      'GET /auth/me': () => (++calls <= 2 ? { status: 503, body: { success: false, error: { code: 'SERVICE_UNAVAILABLE', message: 'asleep' } } } : ok(sampleUser())),
    });
    renderApp('/profile');
    expect(await screen.findByText(/starting the server/i, {}, { timeout: 8000 })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /log in/i })).toBeNull();
    expect(await screen.findByText(sampleUser().name, {}, { timeout: 8000 })).toBeInTheDocument();
    expect(calls).toBe(3);
  }, 15000);

  it('a 401 on GET /auth/me still means signed out (login screen)', async () => {
    mockApi({ 'GET /auth/me': signedOut });
    renderApp('/profile');
    await waitFor(() => expect(window.location.pathname === '/login' || screen.queryAllByRole('button', { name: /log in/i }).length > 0).toBe(true));
  });
});
