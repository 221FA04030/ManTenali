import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ToastProvider, useToast, TOAST_DURATION } from './Toast.jsx';

let api;
function Grab() {
  api = useToast();
  return null;
}
const setup = () => render(<ToastProvider><Grab /></ToastProvider>);
const toasts = () => document.querySelectorAll('[data-toast-type]');

afterEach(() => vi.useRealTimers());

describe('Toast notifications', () => {
  it('has success, error, warning and info, each with its icon and a dismiss button', () => {
    setup();
    act(() => {
      api.success('Post published');
      api.error('Could not save');
      api.warning('Check the address');
    });
    expect([...toasts()].map((t) => t.dataset.toastType).sort()).toEqual(['error', 'success', 'warning']);
    act(() => {
      api.info('Tip: use Near me');
    });
    expect(screen.getByText('Tip: use Near me').closest('[data-toast-type]')).toHaveAttribute('data-toast-type', 'info');
    for (const t of toasts()) {
      expect(t.querySelector('svg')).not.toBeNull();
      expect(t.querySelector('button[aria-label="Dismiss"]')).not.toBeNull();
    }
    // Errors and warnings are announced at once; success and info politely.
    expect(screen.getByText('Could not save').closest('[aria-live]')).toHaveAttribute('aria-live', 'assertive');
    expect(screen.getByText('Tip: use Near me').closest('[aria-live]')).toHaveAttribute('aria-live', 'polite');
  });

  it('dismisses success/info after 3 s and errors/warnings after 5 s', () => {
    vi.useFakeTimers();
    setup();
    act(() => {
      api.success('Saved');
      api.error('Network problem');
    });
    expect(TOAST_DURATION).toMatchObject({ success: 3000, info: 3000, error: 5000, warning: 5000 });
    act(() => vi.advanceTimersByTime(2999));
    expect(screen.getByText('Saved')).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(1));
    expect(screen.queryByText('Saved')).toBeNull();
    expect(screen.getByText('Network problem')).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(2000));
    expect(screen.queryByText('Network problem')).toBeNull();
  });

  it('can be dismissed by hand', async () => {
    setup();
    act(() => {
      api.error('Could not delete');
    });
    await userEvent.setup().click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByText('Could not delete')).toBeNull();
  });

  it('does not stack identical toasts (repeated taps), restarts the timer, and keeps at most three', () => {
    vi.useFakeTimers();
    setup();
    act(() => {
      api.success('Saved');
    });
    act(() => vi.advanceTimersByTime(2000));
    act(() => {
      api.success('Saved');
      api.success('Saved');
    });
    expect(screen.getAllByText('Saved')).toHaveLength(1);
    act(() => vi.advanceTimersByTime(2000)); // 4 s after the first, 2 s after the repeat
    expect(screen.getByText('Saved')).toBeInTheDocument();
    act(() => {
      api.info('a');
      api.info('b');
      api.info('c');
    });
    expect([...toasts()].map((t) => t.textContent)).toEqual(['a', 'b', 'c']);
  });

  it('clears its timers when the app unmounts', () => {
    vi.useFakeTimers();
    const { unmount } = setup();
    act(() => {
      api.success('Bye');
    });
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
