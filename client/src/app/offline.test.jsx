import { describe, it, expect, afterEach, vi } from 'vitest';
import { onlineManager, useQuery, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import { createQueryClient } from './queryClient.js';
import { isPublicQuery, persistOfflineCache, restoreOfflineCache } from './offlineCache.js';
import { apiRequest } from '../lib/apiClient.js';

function Probe({ queryKey, queryFn }) {
  const q = useQuery({ queryKey, queryFn });
  if (q.data) return <p>data: {q.data}</p>;
  if (q.isError) return <p>error: {q.error.code}</p>;
  return <p>loading</p>;
}

afterEach(() => {
  onlineManager.setOnline(true);
  window.localStorage.clear();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('offline behaviour', () => {
  it('a query with nothing to show fails as NETWORK_ERROR instead of loading forever', async () => {
    onlineManager.setOnline(false);
    const client = createQueryClient();
    const queryFn = vi.fn(() => Promise.resolve('fresh'));
    render(
      <QueryClientProvider client={client}>
        <Probe queryKey={['news', 'list', {}]} queryFn={queryFn} />
      </QueryClientProvider>,
    );
    expect(await screen.findByText('error: NETWORK_ERROR')).toBeInTheDocument();
    expect(queryFn).not.toHaveBeenCalled();
  });

  it('a query that already has data keeps showing it offline and refreshes when back online', async () => {
    onlineManager.setOnline(false);
    const client = createQueryClient();
    client.setQueryData(['news', 'list', {}], 'saved copy', { updatedAt: 0 });
    const queryFn = vi.fn(() => Promise.resolve('fresh'));
    render(
      <QueryClientProvider client={client}>
        <Probe queryKey={['news', 'list', {}]} queryFn={queryFn} />
      </QueryClientProvider>,
    );
    expect(await screen.findByText('data: saved copy')).toBeInTheDocument();
    onlineManager.setOnline(true);
    expect(await screen.findByText('data: fresh')).toBeInTheDocument();
  });

  it('only public content is saved for offline reading, and it comes back after a restart', async () => {
    expect(isPublicQuery(['news', 'detail', 'x'])).toBe(true);
    expect(isPublicQuery(['market', 'list', {}])).toBe(true);
    expect(isPublicQuery(['categories', 'business', false])).toBe(true);
    expect(isPublicQuery(['market', 'mine'])).toBe(false);
    expect(isPublicQuery(['businesses', 'mine'])).toBe(false);
    expect(isPublicQuery(['auth', 'me'])).toBe(false);
    expect(isPublicQuery(['favorites', 'mine'])).toBe(false);
    expect(isPublicQuery(['posts', 'feed', {}])).toBe(false);
    expect(isPublicQuery(['search', 'results', {}])).toBe(false);

    vi.useFakeTimers({ shouldAdvanceTime: true });
    const first = createQueryClient();
    const stop = persistOfflineCache(first);
    await first.fetchQuery({ queryKey: ['news', 'detail', 'water-cut'], queryFn: () => ({ title: 'No water' }) });
    await first.fetchQuery({ queryKey: ['auth', 'me'], queryFn: () => ({ email: 'private@example.com' }) });
    await vi.advanceTimersByTimeAsync(2_500);
    stop();
    const saved = window.localStorage.getItem('mt.cache.queries');
    expect(saved).toContain('No water');
    expect(saved).not.toContain('private@example.com');

    const second = createQueryClient();
    restoreOfflineCache(second);
    expect(second.getQueryData(['news', 'detail', 'water-cut'])).toEqual({ title: 'No water' });
    expect(second.getQueryData(['auth', 'me'])).toBeUndefined();
  });

  it('a request that gets no answer fails with TIMEOUT instead of loading forever', async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      'fetch',
      vi.fn((_url, init) => new Promise((_resolve, reject) => init.signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' }))))),
    );
    const pending = apiRequest('/slow', { timeoutMs: 1_000 });
    const check = expect(pending).rejects.toMatchObject({ code: 'TIMEOUT' });
    await vi.advanceTimersByTimeAsync(1_100);
    await check;
  });

  it('an error card says "You\'re offline" when the device has no connection', async () => {
    const { ErrorState } = await import('../components/ui/ErrorState.jsx');
    const { I18nextProvider } = await import('react-i18next');
    const { default: i18n } = await import('./i18n.js');
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    render(
      <I18nextProvider i18n={i18n}>
        <ErrorState error={{ code: 'NETWORK_ERROR' }} onRetry={() => {}} />
      </I18nextProvider>,
    );
    await waitFor(() => expect(screen.getByText("You're offline")).toBeInTheDocument());
    expect(screen.getByRole('button', { name: /Retry|Try again/ })).toBeInTheDocument();
  });
});
