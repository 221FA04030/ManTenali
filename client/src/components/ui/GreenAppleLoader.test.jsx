import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import '../../app/i18n.js';
import { AppleIcon, FullScreenLoader, GreenAppleLoader, PageLoader } from './GreenAppleLoader.jsx';
import { Button } from './Button.jsx';
import { SmartImage } from './SmartImage.jsx';
import { RefreshIndicator } from './RefreshIndicator.jsx';

afterEach(() => vi.useRealTimers());

describe('GreenAppleLoader', () => {
  it('is announced as a status with its message, and plays from a sprite sheet with CSS only', () => {
    render(<GreenAppleLoader message="Loading offers" />);
    const status = screen.getByRole('status');
    expect(status).toHaveTextContent('Loading offers');
    const apple = screen.getByTestId('green-apple');
    expect(apple).toHaveAttribute('aria-hidden', 'true');
    expect(apple.querySelector('img.ga-sheet')).not.toBeNull();
    expect(apple.querySelector('canvas')).toBeNull(); // no WebGL at runtime
  });

  it('has small, medium, large and full-screen sizes, a custom size, and a decorative form', () => {
    render(
      <>
        <AppleIcon size="sm" />
        <AppleIcon size="md" />
        <AppleIcon size="lg" />
        <AppleIcon size="full" />
        <AppleIcon size={56} />
        <GreenAppleLoader decorative />
      </>,
    );
    const sizes = screen.getAllByTestId('green-apple').map((a) => a.style.getPropertyValue('--ga-size'));
    expect(sizes).toEqual(['20px', '40px', '72px', '104px', '56px', '40px']);
    expect(screen.getAllByTestId('green-apple')[0]).toHaveClass('ga-compact'); // no float in buttons
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('page and full-screen loaders mark their area busy and can show a message', () => {
    const { container, unmount } = render(<PageLoader message="Checking your sign-in..." />);
    expect(container.firstChild).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByText('Checking your sign-in...')).toBeVisible();
    unmount();
    render(<FullScreenLoader />);
    expect(screen.getByText('Mana Tenali')).toBeInTheDocument();
  });
});

describe('Button loading', () => {
  it('disables the button, marks it busy, keeps the label in place and shows the loading text', async () => {
    const onClick = vi.fn();
    const { rerender } = render(<Button onClick={onClick}>Create Post</Button>);
    await userEvent.click(screen.getByRole('button', { name: 'Create Post' }));
    expect(onClick).toHaveBeenCalledTimes(1);

    rerender(
      <Button onClick={onClick} loading loadingText="Creating...">
        Create Post
      </Button>,
    );
    const button = screen.getByRole('button');
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByText('Create Post')).toHaveClass('invisible'); // keeps the button's size
    expect(screen.getByText('Creating...')).toBeInTheDocument();
    expect(button.querySelector('[data-testid="green-apple"]')).not.toBeNull();
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(1); // no second submit while loading

    rerender(<Button onClick={onClick}>Create Post</Button>);
    expect(screen.getByRole('button', { name: 'Create Post' })).toBeEnabled();
    expect(screen.queryByText('Creating...')).toBeNull();
  });
});

describe('SmartImage', () => {
  it('lazy-loads with its size and decodes off the main thread; priority images load first', () => {
    render(
      <>
        <SmartImage src="https://example.test/a.jpg" alt="Shop front" width={720} height={405} />
        <SmartImage src="https://example.test/b.jpg" alt="Banner" priority />
      </>,
    );
    const a = screen.getByAltText('Shop front');
    expect(a).toHaveAttribute('loading', 'lazy');
    expect(a).toHaveAttribute('decoding', 'async');
    expect(a).toHaveAttribute('width', '720');
    expect(screen.getByAltText('Banner')).toHaveAttribute('loading', 'eager');
  });

  it('shows a calm placeholder when the image fails', () => {
    render(<SmartImage src="https://example.test/broken.jpg" alt="Event poster" width={16} height={9} />);
    fireEvent.error(screen.getByAltText('Event poster'));
    expect(screen.getByRole('img', { name: 'Event poster' }).tagName).toBe('DIV');
  });
});

describe('RefreshIndicator', () => {
  it('appears only for a slow background refresh of data already on screen', async () => {
    vi.useFakeTimers();
    const client = new QueryClient();
    client.setQueryData(['feed'], { items: [] });
    render(
      <QueryClientProvider client={client}>
        <RefreshIndicator />
      </QueryClientProvider>,
    );
    let resolve;
    act(() => {
      client.fetchQuery({ queryKey: ['feed'], queryFn: () => new Promise((r) => (resolve = r)), staleTime: 0 });
    });
    await act(async () => vi.advanceTimersByTime(300));
    expect(screen.queryByRole('status')).toBeNull(); // quick refreshes stay invisible
    await act(async () => vi.advanceTimersByTime(700));
    expect(screen.getByRole('status')).toHaveTextContent('Updating...');
    await act(async () => resolve({ items: [1] }));
    await act(async () => vi.advanceTimersByTime(20));
    expect(screen.queryByRole('status')).toBeNull();
  });
});
