import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/apiClient.js';
import { persisted } from '../../lib/persistedCache.js';
import { takeEarlyHome } from '../../lib/earlyRequests.js';
import { storage, STORAGE_KEYS } from '../../lib/storage.js';

export const homeKeys = { feed: (params) => ['home', params] };

/**
 * GET /home: banner, Today in Tenali and the Home sections in one request.
 * The last response for the same place is kept on the device and shown at once
 * on the next visit while the fresh one loads (see lib/persistedCache.js).
 */
export function homeFeedOptions(params) {
  return {
    queryKey: homeKeys.feed(params),
    ...persisted(`home.${JSON.stringify(params)}`, async ({ signal }) => {
      // The request public/early.js started before the app loaded, if it matches.
      const early = await takeEarlyHome(params);
      return early ?? api.get('/home', { query: params, signal }).then((r) => r.data);
    }),
    staleTime: 60_000,
    placeholderData: (previous) => previous, // changing area keeps the current sections until the new ones arrive
  };
}

/** The Home feed parameters at app start (the saved area; "near me" always starts off). */
export function startupHomeParams() {
  const area = storage.get(STORAGE_KEYS.AREA, '');
  return area ? { area } : {};
}

export function useHomeFeed(params) {
  return useQuery(homeFeedOptions(params));
}
