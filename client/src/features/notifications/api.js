import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/apiClient.js';
import { useAuth } from '../auth/AuthContext.jsx';

export const notificationKeys = {
  all: ['notifications'],
  list: ['notifications', 'list'],
  unread: ['notifications', 'unread'],
};

export const notificationsApi = {
  list: (query, opts) => api.get('/notifications', { query, ...opts }),
  unread: () => api.get('/notifications/unread-count').then((r) => r.data.unread),
  read: (id) => api.post(`/notifications/${id}/read`, {}).then((r) => r.data),
  readAll: () => api.post('/notifications/read-all', {}).then((r) => r.data),
};

/**
 * Unread count for the bell. Read when the app opens a screen with the bell and when the
 * app comes back to the foreground (no background polling); a minute stale at most.
 */
export function useUnreadNotifications() {
  const { user } = useAuth();
  return useQuery({ queryKey: notificationKeys.unread, queryFn: notificationsApi.unread, enabled: Boolean(user), staleTime: 60_000, refetchOnWindowFocus: true });
}

export function useNotifications() {
  const { user } = useAuth();
  return useInfiniteQuery({
    queryKey: notificationKeys.list,
    queryFn: ({ pageParam, signal }) => notificationsApi.list({ page: pageParam, limit: 20 }, { signal }),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.meta && last.meta.page < last.meta.totalPages ? last.meta.page + 1 : undefined),
    enabled: Boolean(user),
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
  });
}

function useNotificationMutation(mutationFn) {
  const qc = useQueryClient();
  return useMutation({ mutationFn, onSuccess: () => qc.invalidateQueries({ queryKey: notificationKeys.all }) });
}

export const useMarkNotificationRead = () => useNotificationMutation(notificationsApi.read);
export const useMarkAllNotificationsRead = () => useNotificationMutation(notificationsApi.readAll);
