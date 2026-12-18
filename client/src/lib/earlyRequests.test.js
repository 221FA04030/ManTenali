import { describe, it, expect, afterEach } from 'vitest';
import { screen } from '@testing-library/react';
import { takeEarlySession } from './earlyRequests.js';
import { renderApp } from '../test/render.jsx';
import { mockApi, sampleUser } from '../test/mockApi.js';

/** What public/early.js leaves behind: the session answer, kept with its HTTP status. */
const early = (status, body, at = Date.now()) => {
  window.__mtEarly = { at, session: { promise: Promise.resolve({ status, body }) } };
};

afterEach(() => {
  delete window.__mtEarly;
});

describe('takeEarlySession', () => {
  it('a signed-in answer gives the user; nobody signed in (200 null, 401, 403) gives null', async () => {
    early(200, { success: true, data: { id: 'u1' } });
    expect(await takeEarlySession()).toEqual({ user: { id: 'u1' } });
    early(200, { success: true, data: null });
    expect(await takeEarlySession()).toEqual({ user: null });
    early(401, { success: false, error: { code: 'UNAUTHENTICATED' } });
    expect(await takeEarlySession()).toEqual({ user: null });
    early(403, { success: false, error: { code: 'FORBIDDEN' } });
    expect(await takeEarlySession()).toEqual({ user: null });
  });

  it('a server that is waking or failing is no answer: the app asks itself (with its retries)', async () => {
    for (const status of [500, 502, 503, 504, 429]) {
      early(status, null);
      expect(await takeEarlySession()).toBeNull();
    }
    window.__mtEarly = { at: Date.now(), session: { promise: Promise.reject(new TypeError('offline')) } };
    expect(await takeEarlySession()).toBeNull();
  });

  it('is used once only, and not when it is too old', async () => {
    early(200, { success: true, data: { id: 'u1' } });
    expect(await takeEarlySession()).toEqual({ user: { id: 'u1' } });
    expect(takeEarlySession()).toBeNull(); // a refresh of the session always asks the server
    early(200, { success: true, data: { id: 'u1' } }, Date.now() - 60_000);
    expect(takeEarlySession()).toBeNull();
    delete window.__mtEarly;
    expect(takeEarlySession()).toBeNull();
  });
});

describe('app start with the early session answer', () => {
  it('uses it instead of asking GET /auth/me again', async () => {
    const { calls } = mockApi({ 'GET /auth/me': () => ({ success: true, data: sampleUser() }) });
    early(200, { success: true, data: sampleUser() });
    renderApp('/profile');
    expect(await screen.findByDisplayValue(sampleUser().name)).toBeInTheDocument();
    expect(calls.filter((c) => c.path === '/auth/me')).toHaveLength(0);
  });

  it('falls back to asking the server when the early request failed', async () => {
    const { calls } = mockApi({ 'GET /auth/me': () => ({ success: true, data: sampleUser() }) });
    early(503, null);
    renderApp('/profile');
    expect(await screen.findByDisplayValue(sampleUser().name)).toBeInTheDocument();
    expect(calls.filter((c) => c.path === '/auth/me')).toHaveLength(1);
  });
});
