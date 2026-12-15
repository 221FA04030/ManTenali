import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/apiClient.js';

/**
 * Campus Transport reads (server: modules/transport, a gateway to the Where Is My Bus API).
 * Live data is polled only while the screen is visible (React Query pauses refetch intervals in
 * a background tab), and the server shares one bus API read between every student.
 */
export const LIVE_POLL_MS = 10_000;

export const transportKeys = {
  all: ['transport'],
  network: () => ['transport', 'network'],
  live: () => ['transport', 'live'],
  trip: (tripId) => ['transport', 'trip', tripId],
};

/** No retry storm on 503 (not connected / bus API down): the next poll tries again anyway. */
const retry = (count, error) => error?.status !== 503 && error?.status !== 404 && count < 2;

export function useTransportNetwork() {
  return useQuery({
    queryKey: transportKeys.network(),
    queryFn: ({ signal }) => api.get('/transport/network', { signal }).then((r) => r.data),
    staleTime: 60_000,
    retry,
  });
}

export function useLiveBuses() {
  return useQuery({
    queryKey: transportKeys.live(),
    queryFn: ({ signal }) => api.get('/transport/live', { signal }).then((r) => r.data),
    refetchInterval: LIVE_POLL_MS,
    staleTime: LIVE_POLL_MS / 2,
    retry,
  });
}

export function useTrip(tripId) {
  return useQuery({
    queryKey: transportKeys.trip(tripId),
    queryFn: ({ signal }) => api.get(`/transport/trips/${tripId}`, { signal }).then((r) => r.data),
    enabled: Boolean(tripId),
    refetchInterval: LIVE_POLL_MS,
    staleTime: LIVE_POLL_MS / 2,
    retry,
  });
}
