import { describe, it, expect, vi, afterEach } from 'vitest';
import { api, ApiError, buildUrl, setUnauthorizedHandler, errorMessageKey } from './apiClient.js';

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

afterEach(() => {
  vi.restoreAllMocks();
  setUnauthorizedHandler(null);
});

describe('apiClient', () => {
  it('builds URLs and skips empty query values', () => {
    expect(buildUrl('/businesses', { area: 'On campus', page: 2, kind: '', x: undefined })).toBe(
      '/api/v1/businesses?area=On+campus&page=2',
    );
  });

  it('sends a double-tapped identical write once; different or later writes are sent', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => json({ success: true, data: { id: 'p1' } }));
    const [a, b] = await Promise.all([api.post('/posts', { text: 'hello' }), api.post('/posts', { text: 'hello' })]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(a).toEqual(b);
    await api.post('/posts', { text: 'hello' }); // the first had finished: a new tap is a new write
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await Promise.all([api.post('/posts', { text: 'hello' }), api.post('/posts', { text: 'other' })]);
    expect(fetchMock).toHaveBeenCalledTimes(4); // a different body is its own write
    await Promise.all([api.get('/posts'), api.get('/posts')]);
    expect(fetchMock).toHaveBeenCalledTimes(6); // reads are never merged here
  });

  it('a failed write is not kept: trying again sends it again', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => json({ success: false, error: { code: 'INTERNAL', message: 'x' } }, 500));
    await expect(api.post('/reports', { a: 1 })).rejects.toBeInstanceOf(ApiError);
    await expect(api.post('/reports', { a: 1 })).rejects.toBeInstanceOf(ApiError);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('returns data and meta and always sends cookies', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(json({ success: true, data: [1], meta: { page: 1, total: 1 } }));
    const res = await api.get('/things', { query: { page: 1 } });
    expect(res).toEqual({ data: [1], meta: { page: 1, total: 1 } });
    expect(fetchMock.mock.calls[0][1].credentials).toBe('include');
  });

  it('maps the error envelope to ApiError with field errors', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      json(
        {
          success: false,
          error: { code: 'VALIDATION_ERROR', message: 'bad', details: [{ field: 'body.email', message: 'Invalid email' }] },
        },
        400,
      ),
    );
    const err = await api.post('/auth/register', { email: 'x' }).catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(400);
    expect(err.code).toBe('VALIDATION_ERROR');
    expect(err.fieldErrors).toEqual({ email: 'Invalid email' });
    expect(errorMessageKey(err)).toBe('errors.VALIDATION_ERROR');
  });

  it('reports network failures as NETWORK_ERROR', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));
    const err = await api.get('/health').catch((e) => e);
    expect(err.code).toBe('NETWORK_ERROR');
    expect(errorMessageKey({ code: 'WHATEVER' })).toBe('errors.INTERNAL_ERROR');
  });

  it('calls the unauthorized handler on 401', async () => {
    const handler = vi.fn();
    setUnauthorizedHandler(handler);
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      json({ success: false, error: { code: 'UNAUTHENTICATED', message: 'no' } }, 401),
    );
    await api.get('/favorites').catch(() => {});
    expect(handler).toHaveBeenCalledTimes(1);
  });
});
