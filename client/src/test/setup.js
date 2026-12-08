import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, vi } from 'vitest';
import { cleanup, configure } from '@testing-library/react';

// findBy*/waitFor wait up to 3 s (default 1 s): lazy routes are slower when every file runs in parallel.
configure({ asyncUtilTimeout: 3000 });

// jsdom has no scrolling; React Router's ScrollRestoration calls window.scrollTo on navigation.
window.scrollTo = vi.fn();
// ...nor element scrolling (the Home carousels move their slides with el.scrollTo).
if (!Element.prototype.scrollTo) Element.prototype.scrollTo = function scrollTo() {};
import i18n from '../app/i18n.js';
import { mockApi } from './mockApi.js';
import { resetEngagementForTests } from '../features/home/engagement/engagementStore.js';

// Every test starts with an anonymous API mock; tests override routes as needed.
beforeEach(() => {
  mockApi();
});

afterEach(async () => {
  cleanup();
  vi.restoreAllMocks();
  window.localStorage.clear();
  resetEngagementForTests(); // Home shortcut scores live in a module, like a real app session
  if (i18n.language !== 'en') await i18n.changeLanguage('en');
});
