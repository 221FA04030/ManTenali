import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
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
    expect(screen.getByText('Saved').closest('[data-toast-type]')).toHaveClass('toast-in');
    act(() => vi.advanceTimersByTime(1)); // 3 s: it starts to leave (a short fade), then is gone
    expect(screen.getByText('Saved').closest('[data-toast-type]')).toHaveClass('toast-out');
    act(() => vi.advanceTimersByTime(220));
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
    await waitFor(() => expect(screen.queryByText('Could not delete')).toBeNull());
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

  it('shows a short title with an optional one-line description', () => {
    setup();
    act(() => {
      api.success('Post published!', { description: 'Your post is now visible to the community.' });
      api.error({ title: "Couldn't publish your post", description: 'Something went wrong. Please try again.' });
    });
    const ok = screen.getByText('Post published!').closest('[data-toast-type]');
    expect(ok).toHaveAttribute('data-toast-type', 'success');
    expect(ok).toHaveTextContent('Your post is now visible to the community.');
    expect(screen.getByText("Couldn't publish your post").closest('[data-toast-type]')).toHaveTextContent('Something went wrong. Please try again.');
    // Same title, different description: a different toast; exact repeat: not stacked.
    act(() => {
      api.success('Post published!', { description: 'Your post is now visible to the community.' });
    });
    expect(screen.getAllByText('Post published!')).toHaveLength(1);
  });

  it('sits above the bottom navigation on phones and at the top right on wide screens, without taking taps', () => {
    setup();
    act(() => {
      api.info('Profile updated');
    });
    const region = screen.getByText('Profile updated').closest('[aria-live]').parentElement;
    expect(region).toHaveClass('pointer-events-none', 'fixed', 'bottom-[calc(5.25rem+env(safe-area-inset-bottom))]', 'lg:top-4', 'lg:right-4');
    expect(screen.getByText('Profile updated').closest('[data-toast-type]')).toHaveClass('pointer-events-auto');
  });

  it('pauses while pointed at, then finishes the time that was left', () => {
    vi.useFakeTimers();
    setup();
    act(() => {
      api.warning('Your session is about to expire', { description: 'Save your work.' });
    });
    const card = screen.getByText('Your session is about to expire').closest('[data-toast-type]').querySelector('.relative');
    act(() => vi.advanceTimersByTime(4000));
    fireEvent.mouseEnter(card);
    expect(document.querySelector('[data-toast-timer]').style.animationPlayState).toBe('paused');
    act(() => vi.advanceTimersByTime(10_000)); // paused: still there
    expect(screen.getByText('Your session is about to expire')).toBeInTheDocument();
    fireEvent.mouseLeave(card);
    act(() => vi.advanceTimersByTime(999));
    expect(screen.getByText('Your session is about to expire').closest('[data-toast-type]')).toHaveClass('toast-in');
    act(() => vi.advanceTimersByTime(1 + 220)); // the last 1 s, then the leave animation
    expect(screen.queryByText('Your session is about to expire')).toBeNull();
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
