import { useEffect } from 'react';
import { api } from '../../lib/apiClient.js';
import { WIMB_URL } from './transport.js';

/** The only Where Is My Bus screens the frame may ask to open in a new tab (driver and admin sign-in). */
const STAFF_PATHS = ['/admin/login', '/driver/login', '/driver/signup'];

/**
 * Single sign-on for the framed Where Is My Bus app: the student is already signed in here,
 * so they must never see its sign-in screen. When the frame asks
 * ({ type: 'wimb:ticket-request', nonce }), this gets a one-minute, single-use ticket for the
 * signed-in student from Mana Vignan's API (POST /transport/wimb-ticket) and posts it back to
 * the frame only ({ type: 'mana-vignan:wimb-ticket', nonce, ticket }); the Where Is My Bus
 * backend exchanges it for a passenger session. The session cookie itself never leaves this app.
 *
 * Only messages from the frame's own window at the Where Is My Bus origin are answered. If the
 * Mana Vignan session has expired, the request's 401 sends the student to the normal sign-in,
 * the one login they need.
 */
export function useWimbSso(frameRef) {
  useEffect(() => {
    let active = true;
    const onMessage = async (event) => {
      const frame = frameRef.current?.contentWindow;
      if (!frame || event.source !== frame || event.origin !== WIMB_URL) return;
      const data = event.data;
      // Driver and admin screens cannot keep their session inside this frame (the browser drops
      // a cross-site cookie), so the framed app asks for them to open in a new tab instead.
      if (data?.type === 'wimb:open-outside') {
        if (STAFF_PATHS.includes(data.path)) window.open(new URL(data.path, WIMB_URL).toString(), '_blank', 'noopener,noreferrer');
        return;
      }
      if (!data || data.type !== 'wimb:ticket-request' || typeof data.nonce !== 'string' || data.nonce.length > 100) return;
      let ticket = null;
      try {
        ticket = (await api.post('/transport/wimb-ticket', {})).data?.ticket ?? null;
      } catch {
        ticket = null; // the frame goes on signed out; viewing buses needs no account
      }
      if (!active) return;
      frame.postMessage({ type: 'mana-vignan:wimb-ticket', nonce: data.nonce, ticket }, WIMB_URL);
    };
    window.addEventListener('message', onMessage);
    return () => {
      active = false;
      window.removeEventListener('message', onMessage);
    };
  }, [frameRef]);
}
