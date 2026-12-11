import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/apiClient.js';
import { useAuth } from '../auth/AuthContext.jsx';

export const marketKeys = {
  all: ['market'],
  categories: ['market', 'categories'],
  home: (area, categories) => ['market', 'home', area ?? '', categories ?? ''],
  housing: ['market', 'housing'],
  recent: ['market', 'recent'],
  list: (params) => ['market', 'list', params],
  suggest: (q) => ['market', 'suggest', q],
  detail: (id) => ['market', 'detail', id],
  mine: ['market', 'mine'],
  submissions: (filter, category) => ['market', 'submissions', filter ?? 'all', category ?? 'any'],
  submission: (id) => ['market', 'submission', id],
  admin: (params) => ['market', 'admin', params],
  adminCounts: ['market', 'admin', 'counts'],
};

export const marketApi = {
  categories: () => api.get('/marketplace/categories').then((r) => r.data),
  home: (area, categories) => api.get('/marketplace/home', { query: { area, categories } }).then((r) => r.data),
  housing: () => api.get('/marketplace/housing').then((r) => r.data.items),
  recent: () => api.get('/marketplace/recent').then((r) => r.data.items),
  list: (query, opts) => api.get('/marketplace/listings', { query, ...opts }),
  suggest: (q) => api.get('/marketplace/suggest', { query: { q } }).then((r) => r.data),
  detail: (id) => api.get(`/marketplace/listings/${id}`).then((r) => r.data),
  contact: (id) => api.post(`/marketplace/listings/${id}/contact`, {}).then((r) => r.data),
  mine: () => api.get('/marketplace/mine').then((r) => r.data),
  submissions: (query, opts) => api.get('/marketplace/submissions', { query, ...opts }),
  submission: (id) => api.get(`/marketplace/submissions/${id}`).then((r) => r.data),
  create: (body) => api.post('/marketplace/listings', body).then((r) => r.data),
  update: (id, body) => api.patch(`/marketplace/listings/${id}`, body).then((r) => r.data),
  setStatus: (id, status) => api.patch(`/marketplace/listings/${id}/status`, { status }).then((r) => r.data),
  remove: (id) => api.delete(`/marketplace/listings/${id}`).then((r) => r.data),
  adminList: (query) => api.get('/admin/marketplace', { query }),
  adminCounts: () => api.get('/admin/marketplace/counts').then((r) => r.data),
  approve: (id) => api.post(`/admin/marketplace/${id}/approve`, {}).then((r) => r.data),
  reject: (id, reason) => api.post(`/admin/marketplace/${id}/reject`, { reason }).then((r) => r.data),
  requestChanges: (id, note) => api.post(`/admin/marketplace/${id}/request-changes`, { note }).then((r) => r.data),
  feature: (id, featured) => api.patch(`/admin/marketplace/${id}/feature`, { featured }).then((r) => r.data),
  adminUpdate: (id, body) => api.patch(`/admin/marketplace/${id}`, body).then((r) => r.data),
};

/** Category tree, fields and rules (marketplace.categories.js on the server). Rarely changes. */
export function useMarketCategories() {
  return useQuery({ queryKey: marketKeys.categories, queryFn: marketApi.categories, staleTime: 60 * 60_000 });
}

/** `categories`: keys of categories viewed on this device, comma-separated (for "Recommended for you"). */
export function useMarketHome(area, categories, { enabled = true } = {}) {
  return useQuery({
    queryKey: marketKeys.home(area, categories),
    queryFn: () => marketApi.home(area || undefined, categories || undefined),
    placeholderData: (prev) => prev,
    staleTime: 60_000,
    enabled,
  });
}

/** Home's Hostels & Rentals row: the newest approved hostels and rentals that still have room. */
export function useHousingRow() {
  return useQuery({ queryKey: marketKeys.housing, queryFn: marketApi.housing, staleTime: 60_000 });
}

/** Home's Recently Listed row: the newest live ads (any write to the marketplace refreshes it). */
export function useRecentListings() {
  return useQuery({ queryKey: marketKeys.recent, queryFn: marketApi.recent, staleTime: 60_000 });
}

/** A seller's other live ads (the listing page). */
export function useSellerListings(sellerId, exceptId) {
  return useQuery({
    queryKey: marketKeys.list({ seller: sellerId, limit: 7 }),
    queryFn: () => marketApi.list({ seller: sellerId, limit: 7 }).then((r) => r.data),
    enabled: Boolean(sellerId),
    select: (items) => items.filter((l) => l.id !== exceptId).slice(0, 6),
  });
}

/** Browse / search with "load more" (server-side filters and pagination). */
export function useMarketListings(params) {
  return useInfiniteQuery({
    queryKey: marketKeys.list(params),
    queryFn: ({ pageParam, signal }) => marketApi.list({ ...params, page: pageParam, limit: 20 }, { signal }),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.meta && last.meta.page < last.meta.totalPages ? last.meta.page + 1 : undefined),
    placeholderData: (prev) => prev,
  });
}

export function useMarketSuggest(q) {
  return useQuery({ queryKey: marketKeys.suggest(q), queryFn: () => marketApi.suggest(q), enabled: q.trim().length >= 2, staleTime: 60_000 });
}

export function useListing(id) {
  return useQuery({ queryKey: marketKeys.detail(id), queryFn: () => marketApi.detail(id), enabled: Boolean(id) });
}

export function useMyListings() {
  const { user } = useAuth();
  return useQuery({ queryKey: marketKeys.mine, queryFn: marketApi.mine, enabled: Boolean(user) });
}

/**
 * My Submissions (Profile): my ads with their review status, newest first, a page at a time,
 * with summary counts in `meta.summary`. Always re-read when the screen opens and when the
 * app comes back to the foreground, so an admin's decision shows without signing in again.
 */
export function useMySubmissions(filter = 'all', category) {
  const { user } = useAuth();
  return useInfiniteQuery({
    queryKey: marketKeys.submissions(filter, category),
    queryFn: ({ pageParam, signal }) => marketApi.submissions({ filter, category, page: pageParam, limit: 20 }, { signal }),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.meta && last.meta.page < last.meta.totalPages ? last.meta.page + 1 : undefined),
    enabled: Boolean(user),
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
    placeholderData: (prev) => prev,
  });
}

/** One of my submissions (404 for anyone else's). */
export function useMySubmission(id) {
  const { user } = useAuth();
  return useQuery({
    queryKey: marketKeys.submission(id),
    queryFn: () => marketApi.submission(id),
    enabled: Boolean(user && id),
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
  });
}

/** Any write refreshes the seller's list, the listing and the public lists. */
function useMarketMutation(mutationFn) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: marketKeys.all });
      qc.invalidateQueries({ queryKey: ['notifications'] }); // a submission or review decision adds one
    },
  });
}

export const useCreateListing = () => useMarketMutation(marketApi.create);
export const useUpdateListing = () => useMarketMutation(({ id, body }) => marketApi.update(id, body));
/** Admin edit of anyone's ad: saved as is, without sending it back to review. */
export const useAdminUpdateListing = () => useMarketMutation(({ id, body }) => marketApi.adminUpdate(id, body));
export const useListingStatus = () => useMarketMutation(({ id, status }) => marketApi.setStatus(id, status));
export const useRemoveListing = () => useMarketMutation(marketApi.remove);
export const useRevealContact = () => useMutation({ mutationFn: marketApi.contact });

/* ---------- admin ---------- */
export function useAdminListings(params) {
  return useQuery({ queryKey: marketKeys.admin(params), queryFn: () => marketApi.adminList(params), placeholderData: (prev) => prev });
}
export function useAdminCounts() {
  return useQuery({ queryKey: marketKeys.adminCounts, queryFn: marketApi.adminCounts });
}
export const useApproveListing = () => useMarketMutation(marketApi.approve);
export const useRejectListing = () => useMarketMutation(({ id, reason }) => marketApi.reject(id, reason));
export const useRequestChanges = () => useMarketMutation(({ id, note }) => marketApi.requestChanges(id, note));
export const useFeatureListing = () => useMarketMutation(({ id, featured }) => marketApi.feature(id, featured));
