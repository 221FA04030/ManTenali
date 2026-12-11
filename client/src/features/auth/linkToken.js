import { useState } from 'react';

const TOKEN = /(?:^#|&)token=([A-Za-z0-9_-]{43})(?:&|$)/;

/**
 * The one-time token from an emailed link (…/reset-password#token=…). It travels in the URL
 * fragment, which browsers never send to a server. Read once, then removed from the address
 * bar and history, so it is not left behind on a shared phone or copied by accident.
 */
export function useLinkToken() {
  const [token] = useState(() => {
    if (typeof window === 'undefined') return null;
    const match = TOKEN.exec(window.location.hash);
    if (window.location.hash) {
      window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
    }
    return match?.[1] ?? null;
  });
  return token;
}
