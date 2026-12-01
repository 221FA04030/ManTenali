/**
 * The in-memory caches (public reads, categories, session users) are on in
 * development and production. They are off by default under tests, because
 * most tests write straight to the database through models and then read
 * through the API; the cache tests turn them on explicitly.
 */
export const caching = { enabled: process.env.NODE_ENV !== 'test' };
