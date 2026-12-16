import { describe, it, expect, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import { renderApp } from '../../test/render.jsx';
import { mockApi, ok } from '../../test/mockApi.js';
import { WIMB_URL } from './transport.js';

/** Sends a message to the page as if it came from `source` at `origin`. */
function send(data, { origin = WIMB_URL, source } = {}) {
  window.dispatchEvent(new MessageEvent('message', { data, origin, source }));
}

async function openFrame(handlers) {
  const api = mockApi(handlers);
  renderApp('/transport/where-is-my-bus');
  const frame = await screen.findByTitle('Where Is My Bus live bus tracking');
  const post = vi.spyOn(frame.contentWindow, 'postMessage').mockImplementation(() => {});
  return { api, frame, post };
}

describe('Where Is My Bus single sign-on', () => {
  it('answers the frame with a ticket for the signed-in student, to its origin only', async () => {
    const { api, frame, post } = await openFrame({ 'POST /transport/wimb-ticket': () => ok({ ticket: 'signed.ticket.value', expiresIn: 60 }) });
    send({ type: 'wimb:ticket-request', nonce: 'n-1' }, { source: frame.contentWindow });
    await waitFor(() => expect(post).toHaveBeenCalledTimes(1));
    expect(post).toHaveBeenCalledWith({ type: 'mana-vignan:wimb-ticket', nonce: 'n-1', ticket: 'signed.ticket.value' }, WIMB_URL);
    expect(api.calls.filter((c) => c.path === '/transport/wimb-ticket')).toHaveLength(1);
    // No sign-in screen anywhere.
    expect(screen.queryByRole('heading', { name: /sign in|log in/i })).not.toBeInTheDocument();
  });

  it('ignores requests from other windows, other origins or of another kind', async () => {
    const { api, frame, post } = await openFrame({ 'POST /transport/wimb-ticket': () => ok({ ticket: 't', expiresIn: 60 }) });
    send({ type: 'wimb:ticket-request', nonce: 'x' }, { source: window }); // not the frame
    send({ type: 'wimb:ticket-request', nonce: 'x' }, { source: frame.contentWindow, origin: 'https://evil.example' });
    send({ type: 'something-else', nonce: 'x' }, { source: frame.contentWindow });
    send({ type: 'wimb:ticket-request' }, { source: frame.contentWindow }); // no nonce
    await new Promise((r) => setTimeout(r, 50));
    expect(post).not.toHaveBeenCalled();
    expect(api.calls.filter((c) => c.path === '/transport/wimb-ticket')).toHaveLength(0);
  });

  it('opens driver and admin sign-in in a new tab on request from the frame, and nothing else', async () => {
    const { frame } = await openFrame({});
    const open = vi.spyOn(window, 'open').mockImplementation(() => null);
    send({ type: 'wimb:open-outside', path: '/admin/login' }, { source: frame.contentWindow });
    expect(open).toHaveBeenCalledWith(`${WIMB_URL}/admin/login`, '_blank', 'noopener,noreferrer');
    send({ type: 'wimb:open-outside', path: '/driver/login' }, { source: frame.contentWindow });
    expect(open).toHaveBeenLastCalledWith(`${WIMB_URL}/driver/login`, '_blank', 'noopener,noreferrer');
    open.mockClear();
    // Any other path, another site, or another window is ignored.
    send({ type: 'wimb:open-outside', path: 'https://evil.example/' }, { source: frame.contentWindow });
    send({ type: 'wimb:open-outside', path: '//evil.example/admin/login' }, { source: frame.contentWindow });
    send({ type: 'wimb:open-outside', path: '/admin' }, { source: frame.contentWindow });
    send({ type: 'wimb:open-outside', path: '/admin/login' }, { source: frame.contentWindow, origin: 'https://evil.example' });
    send({ type: 'wimb:open-outside', path: '/admin/login' }, { source: window });
    expect(open).not.toHaveBeenCalled();
    open.mockRestore();
  });

  it('answers without a ticket when single sign-on is unavailable, so the frame stays usable', async () => {
    const down = { status: 503, body: { success: false, error: { code: 'SERVICE_UNAVAILABLE', message: 'x' } } };
    const { frame, post } = await openFrame({ 'POST /transport/wimb-ticket': () => down });
    send({ type: 'wimb:ticket-request', nonce: 'n-2' }, { source: frame.contentWindow });
    await waitFor(() => expect(post).toHaveBeenCalledWith({ type: 'mana-vignan:wimb-ticket', nonce: 'n-2', ticket: null }, WIMB_URL));
  });
});
