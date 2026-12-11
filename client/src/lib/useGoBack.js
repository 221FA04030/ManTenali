import { useNavigate } from 'react-router-dom';

/**
 * Is there an earlier screen of this app to go back to? React Router numbers the entries it
 * creates (`history.state.idx`, 0 for the first). `window.history.length` is not a safe test:
 * a new tab or a fresh app start already has entries from outside the app, so going back from a
 * screen opened by a link left the app (a blank page in the Android app) instead of going Home.
 */
export function canGoBackInApp() {
  return (window.history.state?.idx ?? 0) > 0;
}

/** The in-app back button: the previous screen, or `fallback` (Home) when this screen was opened directly. */
export function useGoBack(fallback = '/') {
  const navigate = useNavigate();
  return () => (canGoBackInApp() ? navigate(-1) : navigate(fallback, { replace: true }));
}
