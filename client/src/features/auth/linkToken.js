import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';

const TOKEN = /(?:^#|&)token=([A-Za-z0-9_-]{43})(?:&|$)/;
const tokenIn = (hash) => TOKEN.exec(hash ?? '')?.[1] ?? null;

/**
 * The one-time token from an emailed link (…/reset-password#token=…). It travels in the URL
 * fragment, which browsers never send to a server.
 *
 * Read during render (the first one, and again whenever the fragment changes: a link opened
 * in a tab that is already on this page only changes the fragment, without reloading), then
 * removed from the address bar and history in an effect, so it is not left behind on a shared
 * phone. Reading stays pure because React may call a state initializer twice.
 */
export function useLinkToken() {
  const { hash } = useLocation();
  const [token, setToken] = useState(() => tokenIn(typeof window === 'undefined' ? '' : window.location.hash));
  const fromHash = tokenIn(hash);
  if (fromHash && fromHash !== token) setToken(fromHash); // a newer link opened on this page
  useEffect(() => {
    if (window.location.hash) {
      window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
    }
  }, [hash]);
  return fromHash ?? token;
}
