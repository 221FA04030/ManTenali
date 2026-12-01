import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import '../../app/i18n.js';
import { LoadingSpinner, PageSpinner, SpinnerIcon } from './LoadingSpinner.jsx';
import { Button } from './Button.jsx';
import { SmartImage } from './SmartImage.jsx';
import { RefreshIndicator } from './RefreshIndicator.jsx';

afterEach(() => vi.useRealTimers());

describe('LoadingSpinner', () => {
  it('is announced as a status with a label, and rotates with CSS only', () => {
    render(<LoadingSpinner label="Loading offers" />);
    const status = screen.getByRole('status');
    expect(status).toHaveTextContent('Loading offers');
    const svg = status.querySelector('svg');
    expect(svg).toHaveClass('mt-spinner');
    expect(svg).toHaveAttribute('aria-hidden', 'true');
  });

  it('has three sizes and a decorative form without its own announcement', () => {
    const { container } = render(
      <>
        <SpinnerIcon size="sm" />
        <SpinnerIcon size="md" />
        <SpinnerIcon size="lg" />
        <LoadingSpinner decorative />
      </>,
    );
    expect([...container.querySelectorAll('svg')].map((s) => s.getAttribute('width'))).toEqual(['18', '32', '52', '32']);
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('the page spinner marks its area busy', () => {
    const { container } = render(<PageSpinner />);
    expect(container.firstChild).toHaveAttribute('aria-busy', 'true');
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
    expect(button.querySelector('svg.mt-spinner')).not.toBeNull();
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
