import { QueryClient } from '@tanstack/react-query';
import { ApiError } from '../lib/apiClient.js';

/**
 * Offline behaviour:
 * - A query that already has data (from this session or the saved offline copy)
 *   pauses while offline and keeps showing that data; it refreshes by itself
 *   when the connection returns (refetchOnReconnect).
 * - A query with nothing to show would otherwise pause on a loader forever, so
 *   it is turned into a NETWORK_ERROR at once: pages show their error state
 *   ("You're offline" + Retry) instead of an endless skeleton.
 * - Mutations (form submissions) are never paused: offline they fail straight
 *   away with a clear message, nothing is reported as sent, and the form keeps
 *   what was typed (forms reset only on success).
 */
export function failPausedQueriesWithoutData(client) {
  return client.getQueryCache().subscribe((event) => {
    const q = event.query;
    if (event.type !== 'updated' || q.state.fetchStatus !== 'paused' || q.state.data !== undefined) return;
    q.cancel({ silent: true }).catch(() => {});
    q.setState({
      status: 'error',
      fetchStatus: 'idle',
      error: new ApiError({ code: 'NETWORK_ERROR', message: 'You are offline.' }),
      errorUpdatedAt: Date.now(),
    });
  });
}

export function createQueryClient() {
  const client = new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 60_000,
        // Kept a day so content opened earlier (and the saved offline copy) stays readable offline.
        gcTime: 24 * 60 * 60_000,
        refetchOnWindowFocus: false,
        retry: (failureCount, error) => {
          // Don't retry client errors (validation, auth, not found) or a request that timed out.
          if ((error?.status >= 400 && error?.status < 500) || error?.code === 'TIMEOUT') return false;
          return failureCount < 2;
        },
      },
      mutations: { retry: false, networkMode: 'always' },
    },
  });
  failPausedQueriesWithoutData(client);
  return client;
}
