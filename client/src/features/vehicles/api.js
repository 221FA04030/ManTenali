import { useInfiniteQuery } from '@tanstack/react-query';
import { marketApi, marketKeys } from '../marketplace/api.js';
import { RENTAL_QUERY } from './vehicles.js';

const LIMIT = 20;

/** Same order as the server's: featured first, then the chosen sort. */
function compare(sort) {
  const price = (l) => l.price ?? 0;
  const time = (l) => new Date(l.postedAt ?? 0).getTime();
  return (a, b) => {
    if (Boolean(b.featured) !== Boolean(a.featured)) return b.featured ? 1 : -1;
    if (sort === 'price_asc') return price(a) - price(b);
    if (sort === 'price_desc') return price(b) - price(a);
    return time(b) - time(a);
  };
}

/**
 * Rent ads of one or more vehicle subcategories (bikes = motorcycles + scooters), with "load
 * more". The listings API takes one subcategory, so each page asks for each subcategory's page
 * and merges them in the server's order. Each page looks like a listings page: { data, meta }.
 */
export function useRentalListings(subcategories, filters) {
  return useInfiniteQuery({
    queryKey: marketKeys.list({ rentals: subcategories.join(','), ...RENTAL_QUERY, ...filters }),
    queryFn: async ({ pageParam, signal }) => {
      const results = await Promise.all(
        subcategories.map((subcategory) => marketApi.list({ ...RENTAL_QUERY, ...filters, subcategory, page: pageParam, limit: LIMIT }, { signal })),
      );
      return {
        data: results.flatMap((r) => (r.meta?.page ?? pageParam) === pageParam ? r.data : []).sort(compare(filters.sort)),
        meta: {
          page: pageParam,
          total: results.reduce((n, r) => n + (r.meta?.total ?? r.data.length), 0),
          more: results.some((r) => r.meta && r.meta.page < r.meta.totalPages),
        },
      };
    },
    initialPageParam: 1,
    getNextPageParam: (last) => (last.meta.more ? last.meta.page + 1 : undefined),
    placeholderData: (prev) => prev,
  });
}
