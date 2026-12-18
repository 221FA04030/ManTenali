import { describe, it, expect, vi, afterEach } from 'vitest';
import { api, ApiError, buildUrl, setUnauthorizedHandler, errorMessageKey, isServerWaking, waitForServer, sendOnceAwake } from './apiClient.js';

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

describe('waking server', () => {
  const waking = new ApiError({ status: 502, code: 'HTTP_502', message: 'x' });
  // A fake clock: each pause moves time on instead of waiting.
  const clock = () => {
    let t = 0;
    return { now: () => t, sleep: async (ms) => { t += ms; } };
  };

  it('isServerWaking: timeout and 502-504 only (not offline, wrong password, blocked or rate limited)', () => {
    expect(isServerWaking(new ApiError({ code: 'TIMEOUT', message: 'x' }))).toBe(true);
    for (const s of [502, 503, 504]) expect(isServerWaking(new ApiError({ status: s, code: 'x', message: 'x' }))).toBe(true);
    for (const s of [400, 401, 403, 429, 500]) expect(isServerWaking(new ApiError({ status: s, code: 'x', message: 'x' }))).toBe(false);
    expect(isServerWaking(new ApiError({ code: 'NETWORK_ERROR', message: 'x' }))).toBe(false);
  });

  it('waitForServer asks /health with growing pauses until it answers', async () => {
    let n = 0;
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => (++n < 4 ? json({}, 503) : json({ success: true, data: { status: 'ok' } })));
    const c = clock();
    await waitForServer({ budgetMs: 60_000, ...c });
    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(String(fetchMock.mock.calls[0][0])).toBe('/api/v1/health');
    expect(c.now()).toBe(1000 + 2000 + 4000);
  });

  it('waitForServer gives up after its budget (never waits forever)', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => json({}, 502));
    const c = clock();
    await expect(waitForServer({ budgetMs: 30_000, ...c })).rejects.toMatchObject({ status: 502 });
    expect(c.now()).toBe(30_000);
    expect(fetchMock.mock.calls.length).toBeLessThan(12);
  });

  it('waitForServer stops at once when the device is offline', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(waitForServer({ budgetMs: 60_000, ...clock() })).rejects.toMatchObject({ code: 'NETWORK_ERROR' });
  });

  it('sendOnceAwake sends at most twice, the second time only after the server answers', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => json({ success: true, data: {} }));
    const send = vi.fn().mockRejectedValueOnce(waking).mockResolvedValueOnce('signed in');
    const onWaiting = vi.fn();
    await expect(sendOnceAwake(send, { onWaiting, ...clock() })).resolves.toBe('signed in');
    expect(send).toHaveBeenCalledTimes(2);
    expect(onWaiting).toHaveBeenCalledTimes(1);

    const stillDown = vi.fn().mockRejectedValue(waking);
    await expect(sendOnceAwake(stillDown, clock())).rejects.toBe(waking);
    expect(stillDown).toHaveBeenCalledTimes(2);
  });

  it('sendOnceAwake never resends a refused sign-in', async () => {
    const wrong = new ApiError({ status: 401, code: 'UNAUTHENTICATED', message: 'x' });
    const send = vi.fn().mockRejectedValue(wrong);
    await expect(sendOnceAwake(send)).rejects.toBe(wrong);
    expect(send).toHaveBeenCalledTimes(1);
  });
});
