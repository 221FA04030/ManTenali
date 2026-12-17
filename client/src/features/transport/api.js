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

/** No retry storm on 503 (not set up / bus API waking or down): the next poll tries again anyway. */
const retry = (count, error) => error?.status !== 503 && error?.status !== 404 && count < 2;

/**
 * Why bus tracking failed, for the message students see:
 * 'waking' (the bus service is starting, usually under a minute), 'not_configured'
 * (this app is not connected to it), 'unreachable', 'offline' or 'other'.
 */
export function transportFailure(error) {
  if (!error) return null;
  if (error.code === 'NETWORK_ERROR' && typeof navigator !== 'undefined' && navigator.onLine === false) return 'offline';
  if (error.code === 'TIMEOUT') return 'waking';
  const reason = error.details?.reason;
  if (error.status === 503) return ['waking', 'not_configured', 'unreachable'].includes(reason) ? reason : 'unreachable';
  return 'other';
}

export function useTransportNetwork() {
  return useQuery({
    queryKey: transportKeys.network(),
    queryFn: ({ signal }) => api.get('/transport/network', { signal }).then((r) => r.data),
    staleTime: 60_000,
    // Routes failed (the bus service was asleep, say): load them again on their own once it is up.
    refetchInterval: (query) => (query.state.status === 'error' ? 15_000 : false),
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
