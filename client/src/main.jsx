import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/index.css';
import './app/i18n.js';
import { AppProviders } from './app/AppProviders.jsx';
import { AppRouter } from './app/router.jsx';
import { initErrorReporting } from './lib/errorReporting.js';
import { createQueryClient } from './app/queryClient.js';
import { homeFeedOptions, startupHomeParams } from './features/home/api.js';
import { categoryListOptions } from './features/categories/api.js';

// Start the first screen's data now, in parallel with React starting up (the
// Home page and the shortcuts ask for the same queries and reuse these).
const queryClient = createQueryClient();
if (window.location.pathname === '/') {
  queryClient.prefetchQuery(homeFeedOptions(startupHomeParams()));
  queryClient.prefetchQuery(categoryListOptions('business'));
}

// Optional (VITE_SENTRY_DSN); never delays the first render.
initErrorReporting().catch(() => {});

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <AppProviders queryClient={queryClient}>
      <AppRouter />
    </AppProviders>
  </StrictMode>,
);
