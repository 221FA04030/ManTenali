import { describe, it, expect, vi } from 'vitest';
import { lazyPage, prefetchOnIntent } from './lazyPage.js';

describe('page code prefetch on intent', () => {
  it('starts loading a page once, when a link to it is touched or hovered, and nothing before', () => {
    const loader = vi.fn(() => Promise.resolve({ default: () => null }));
    const other = vi.fn(() => Promise.resolve({ default: () => null }));
    lazyPage(loader, { path: /^\/offers\/?$/ });
    lazyPage(other, { path: /^\/news\/?$/ });
    prefetchOnIntent();
    expect(loader).not.toHaveBeenCalled(); // nothing on idle

    const link = document.createElement('a');
    link.href = '/offers';
    link.innerHTML = '<span>Offers</span>';
    document.body.appendChild(link);
    link.firstChild.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
    link.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(loader).toHaveBeenCalledTimes(1);
    expect(other).not.toHaveBeenCalled();
    link.remove();
  });
});

describe('page loading signal', () => {
  it('is on while a page React asked for is downloading, and off while the page loader shows it', async () => {
    const { pageLoads } = await import('./lazyPage.js');
    const { render, act } = await import('@testing-library/react');
    const { Suspense, createElement } = await import('react');
    let finish;
    const Page = lazyPage(() => new Promise((r) => (finish = r)));
    const seen = [];
    const off = pageLoads.subscribe(() => seen.push(pageLoads.getSnapshot()));
    render(createElement(Suspense, { fallback: null }, createElement(Page)));
    await act(async () => {});
    expect(pageLoads.getSnapshot()).toBe(true);
    const hide = pageLoads.fallbackShown();
    await act(async () => {});
    expect(pageLoads.getSnapshot()).toBe(false); // one loader at a time
    hide();
    await act(async () => finish({ default: () => null }));
    expect(pageLoads.getSnapshot()).toBe(false);
    expect(seen).toContain(true);
    off();
  });
});
