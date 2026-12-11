import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import '../../app/i18n.js';
import { Modal } from './Modal.jsx';
import { ErrorState } from './ErrorState.jsx';
import { canGoBackInApp } from '../../lib/useGoBack.js';
import { closeTopOverlay } from '../../lib/systemBack.js';

afterEach(() => window.history.replaceState(null, ''));

describe('in-app back button', () => {
  it('goes back only when an earlier screen of the app exists', () => {
    // A screen opened from a link or at app start: the router's first entry (idx 0), even
    // though the tab already has other history entries.
    window.history.replaceState({ idx: 0 }, '');
    expect(canGoBackInApp()).toBe(false);
    window.history.replaceState(null, '');
    expect(canGoBackInApp()).toBe(false);
    window.history.replaceState({ idx: 2 }, '');
    expect(canGoBackInApp()).toBe(true);
  });
});

describe('system back button (Android)', () => {
  it('closes the newest open dialog first, and reports when nothing was open', () => {
    const closeOuter = vi.fn();
    const closeInner = vi.fn();
    const { rerender } = render(
      <>
        <Modal open onClose={closeOuter} title="Outer">
          outer
        </Modal>
        <Modal open onClose={closeInner} title="Inner">
          inner
        </Modal>
      </>,
    );
    act(() => expect(closeTopOverlay()).toBe(true));
    expect(closeInner).toHaveBeenCalledTimes(1);
    expect(closeOuter).not.toHaveBeenCalled();
    expect(window.__mvBack).toBe(closeTopOverlay);

    rerender(
      <>
        <Modal open={false} onClose={closeOuter} title="Outer" />
        <Modal open={false} onClose={closeInner} title="Inner" />
      </>,
    );
    expect(closeTopOverlay()).toBe(false); // nothing open: the app goes back a screen
    expect(closeOuter).not.toHaveBeenCalled();
  });
});

describe('ErrorState Try again', () => {
  it('reloads every failed section of the screen, not only its own', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    let up = false;
    const fetchA = vi.fn(async () => {
      if (!up) throw new Error('down');
      return 'A ok';
    });
    const fetchB = vi.fn(async () => {
      if (!up) throw new Error('down');
      return 'B ok';
    });
    function Section({ name, fn }) {
      const q = useQuery({ queryKey: [name], queryFn: fn });
      if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} title={`${name} failed`} />;
      return <p>{q.data ?? 'loading'}</p>;
    }
    render(
      <QueryClientProvider client={client}>
        <Section name="A" fn={fetchA} />
        <Section name="B" fn={fetchB} />
      </QueryClientProvider>,
    );
    expect(await screen.findByText('A failed')).toBeInTheDocument();
    expect(await screen.findByText('B failed')).toBeInTheDocument();

    up = true;
    await userEvent.click(screen.getAllByRole('button', { name: /try again/i })[0]);
    expect(await screen.findByText('A ok')).toBeInTheDocument();
    expect(await screen.findByText('B ok')).toBeInTheDocument();
  });

  it('still works without a query provider', async () => {
    const onRetry = vi.fn();
    render(<ErrorState error={null} onRetry={onRetry} />);
    await userEvent.click(screen.getByRole('button', { name: /try again/i }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
