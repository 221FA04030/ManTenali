import { useCallback, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/apiClient.js';
import { persisted } from '../../lib/persistedCache.js';
import { takeEarlyCategories } from '../../lib/earlyRequests.js';

export const categoryKeys = {
  list: (type, includeInactive = false) => ['categories', type ?? 'all', includeInactive],
};

export const categoriesApi = {
  list: (type, { includeInactive } = {}) =>
    api.get('/categories', { query: { type, includeInactive: includeInactive ? 'true' : undefined } }).then((r) => r.data),
  create: (body) => api.post('/categories', body).then((r) => r.data),
  update: (id, body) => api.patch(`/categories/${id}`, body).then((r) => r.data),
};

/**
 * Query options for a category list. Rarely changes -> long cache. The public
 * business list (Home shortcuts, directories) is also kept on the device, so a
 * repeat visit has working category links at once (refreshed in the background).
 */
export function categoryListOptions(type, { includeInactive = false } = {}) {
  const fetcher = () => categoriesApi.list(type, { includeInactive });
  const publicBusiness = type === 'business' && !includeInactive;
  // The public business list may already be on its way (public/early.js).
  const firstFetch = async () => (await takeEarlyCategories()) ?? fetcher();
  return {
    queryKey: categoryKeys.list(type, includeInactive),
    ...(publicBusiness ? persisted('categories.business', firstFetch) : { queryFn: fetcher }),
    staleTime: 30 * 60_000,
  };
}

/** Active categories of a type (business | event | news). */
export function useCategories(type, { includeInactive = false, enabled = true } = {}) {
  return useQuery({ ...categoryListOptions(type, { includeInactive }), enabled });
}

/**
 * Options for an edit form: the active categories plus the item's CURRENT
 * category when it has since been deactivated (marked `inactive`), so editing
 * keeps it instead of silently dropping it. The server accepts an unchanged
 * category; choosing a different one must be active.
 */
export function withCurrentCategory(active = [], current) {
  if (!current?.id || active.some((c) => c.id === current.id)) return active;
  return [...active, { ...current, inactive: true }];
}

/**
 * Flat list (with parentId) -> [{ ...main, children: [...subs] }], keeping
 * server order. Subcategories whose main category is missing are dropped.
 */
export function buildCategoryTree(list = []) {
  const mains = list.filter((c) => !c.parentId).map((c) => ({ ...c, children: [] }));
  const byId = new Map(mains.map((m) => [m.id, m]));
  for (const c of list) if (c.parentId && byId.has(c.parentId)) byId.get(c.parentId).children.push(c);
  return mains;
}

/** Business categories as a two-level tree. */
export function useCategoryTree(type = 'business', options) {
  const query = useCategories(type, options);
  const tree = useMemo(() => (query.data ? buildCategoryTree(query.data) : []), [query.data]);
  return { ...query, tree };
}

/**
 * The main "shopping" category is shown as Local Businesses: every non-food
 * shop (clothing, supermarkets, grocery, electronics, other retail) under one
 * name. Same category, id, slug and businesses; only the label changes. It
 * applies while the stored name is still the original "Shopping", so a name an
 * admin sets later in Admin > Categories wins.
 */
export const LOCAL_BUSINESSES_SLUG = 'shopping';
const LOCAL_BUSINESSES_NAME = { en: 'Local Businesses', te: 'స్థానిక వ్యాపారాలు' };

/** Display name in the current language (Telugu falls back to English). */
export function categoryName(category, lang) {
  if (!category) return '';
  const name = category.slug === LOCAL_BUSINESSES_SLUG && !category.parentId && (!category.name?.en || category.name.en === 'Shopping') ? LOCAL_BUSINESSES_NAME : category.name;
  return (lang === 'te' && name?.te) || name?.en || '';
}

/**
 * Links to a main business category by slug (Home shortcuts, Discover rows):
 * { to: '/businesses?categoryId=...' } once categories load; the full list while
 * they load or cannot be fetched; { missing: true } when the category does not
 * exist (shown as "Coming soon").
 */
export function useBusinessCategoryLink() {
  const { data, isSuccess } = useCategories('business');
  return useCallback(
    (slug) => {
      const c = data?.find((x) => x.slug === slug && !x.parentId);
      if (c) return { to: `/businesses?categoryId=${c.id}` };
      return isSuccess ? { missing: true } : { to: '/businesses' };
    },
    [data, isSuccess],
  );
}
