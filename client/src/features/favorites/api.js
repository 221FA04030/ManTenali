import { useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/apiClient.js';
import { useAuth } from '../auth/AuthContext.jsx';

export const favoriteKeys = { mine: ['favorites', 'mine'] };

export const favoritesApi = {
  list: () => api.get('/favorites').then((r) => r.data),
  add: (targetType, targetId) => api.post('/favorites', { targetType, targetId }).then((r) => r.data),
  remove: (id) => api.delete(`/favorites/${id}`).then((r) => r.data),
};

/** My saved items (only fetched when signed in). */
export function useFavorites() {
  const { user } = useAuth();
  return useQuery({ queryKey: favoriteKeys.mine, queryFn: favoritesApi.list, enabled: Boolean(user), staleTime: 60_000 });
}

/**
 * Saved state and toggle for one item. `ready` is false while a signed-in
 * person's saved list is still loading: until then we don't know whether the
 * item is saved, so the button must not show (or act on) a guess.
 */
export function useSaved(targetType, targetId) {
  const qc = useQueryClient();
  const { data, isLoading } = useFavorites();
  const entry = useMemo(() => (data ?? []).find((f) => f.targetType === targetType && f.targetId === targetId), [data, targetType, targetId]);
  // Optimistic: the button flips at once; if the request fails the list is put back as it was.
  const mutation = useMutation({
    mutationFn: () => (entry ? favoritesApi.remove(entry.id) : favoritesApi.add(targetType, targetId)),
    onMutate: async () => {
      await qc.cancelQueries({ queryKey: favoriteKeys.mine });
      const previous = qc.getQueryData(favoriteKeys.mine);
      qc.setQueryData(favoriteKeys.mine, (list = []) =>
        entry ? list.filter((f) => f.id !== entry.id) : [...list, { id: `pending-${targetType}-${targetId}`, targetType, targetId, pending: true }],
      );
      return { previous };
    },
    onError: (_err, _vars, ctx) => qc.setQueryData(favoriteKeys.mine, ctx?.previous),
    onSettled: () => qc.invalidateQueries({ queryKey: favoriteKeys.mine }),
  });
  return { saved: Boolean(entry), toggle: mutation.mutateAsync, pending: mutation.isPending, ready: !isLoading };
}

export function useRemoveFavorite() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: favoritesApi.remove, onSettled: () => qc.invalidateQueries({ queryKey: favoriteKeys.mine }) });
}
