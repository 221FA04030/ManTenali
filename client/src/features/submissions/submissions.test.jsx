import { describe, it, expect } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderApp } from '../../test/render.jsx';
import { mockApi, ok } from '../../test/mockApi.js';
import { stepStates } from './status.js';

const sub = (over = {}) => ({
  id: '6a00000000000000000000a1',
  title: 'Honda Activa for daily rent',
  category: 'bike-rental',
  marketCategory: 'vehicles',
  subcategory: 'scooters',
  listingType: 'rent',
  image: null,
  submittedAt: '2026-12-01T10:00:00.000Z',
  createdAt: '2026-12-01T10:00:00.000Z',
  statusChangedAt: '2026-12-01T10:00:00.000Z',
  status: 'UNDER_REVIEW',
  listingStatus: 'pending',
  approved: false,
  published: false,
  reviewedAt: null,
  publishedAt: null,
  expiresAt: null,
  closedAt: null,
  adminFeedback: null,
  ...over,
});
const SUMMARY = { total: 4, underReview: 1, approved: 1, rejected: 1, changesRequested: 1, drafts: 0, takenDown: 0 };
const page = (items, summary = SUMMARY) => ok(items, { page: 1, limit: 20, total: items.length, totalPages: 1, summary });

const ALL = [
  sub(),
  sub({ id: '6a00000000000000000000a2', title: 'Redmi Note 12', category: 'product', status: 'PUBLISHED', approved: true, published: true, image: { url: 'https://res.cloudinary.com/x/image/upload/v1/p.jpg' } }),
  sub({ id: '6a00000000000000000000a3', title: 'Swift for rent', category: 'car-rental', status: 'REJECTED', adminFeedback: 'Photos are missing' }),
  sub({ id: '6a00000000000000000000a4', title: 'PG room', category: 'house', status: 'CHANGES_REQUESTED', adminFeedback: 'Add the deposit' }),
];

describe('submission steps', () => {
  it('never shows a later step done before the server says so', () => {
    expect(stepStates({ status: 'UNDER_REVIEW' })).toEqual(['done', 'current', 'upcoming']);
    expect(stepStates({ status: 'CHANGES_REQUESTED' })).toEqual(['done', 'current', 'upcoming']);
    expect(stepStates({ status: 'REJECTED' })).toEqual(['done', 'failed', 'upcoming']);
    expect(stepStates({ status: 'PUBLISHED' })).toEqual(['done', 'done', 'done']);
    expect(stepStates({ status: 'DRAFT' })).toEqual(['current', 'upcoming', 'upcoming']);
    expect(stepStates({ status: 'TAKEN_DOWN', approved: true })).toEqual(['done', 'done', 'failed']);
    expect(stepStates({ status: 'TAKEN_DOWN', approved: false })).toEqual(['done', 'failed', 'upcoming']);
  });
});

describe('My Submissions', () => {
  it('shows the server counts and every submission with its category, status and feedback', async () => {
    mockApi({ 'GET /marketplace/submissions': () => page(ALL) });
    renderApp('/profile/submissions');
    expect(await screen.findByText('Honda Activa for daily rent')).toBeInTheDocument();
    const summary = screen.getByLabelText('Summary');
    expect(within(summary).getByRole('button', { name: /4\s*Total/ })).toBeInTheDocument();
    expect(screen.getByText(/Rentals → Bikes/)).toBeInTheDocument();
    expect(screen.getByText(/Rentals → Cars/)).toBeInTheDocument();
    expect(screen.getByText(/Marketplace → Products/)).toBeInTheDocument();
    expect(screen.getByText(/Housing → Rooms \/ Houses/)).toBeInTheDocument();
    expect(screen.getAllByText('Approved & published').length).toBeGreaterThan(0);
    expect(screen.getByText('Your submission was not approved.')).toBeInTheDocument();
    const links = screen.getAllByRole('link', { name: /View details/ });
    expect(links[0]).toHaveAttribute('href', '/profile/submissions/6a00000000000000000000a1');
  });

  it('filters by status and by type through the server (no counting in the browser)', async () => {
    const user = userEvent.setup();
    const { calls } = mockApi({
      'GET /marketplace/submissions': ({ query }) => page(query.filter === 'rejected' ? [ALL[2]] : ALL),
    });
    renderApp('/profile/submissions');
    await screen.findByText('Honda Activa for daily rent');
    await user.click(within(screen.getByRole('group', { name: 'Filter by status' })).getByRole('button', { name: /^Rejected/ }));
    await waitFor(() => expect(screen.queryByText('Honda Activa for daily rent')).toBeNull());
    expect(screen.getByText('Swift for rent')).toBeInTheDocument();
    await user.click(within(screen.getByRole('group', { name: 'Filter by type' })).getByRole('button', { name: 'Cars' }));
    await waitFor(() => expect(calls.some((c) => c.path === '/marketplace/submissions' && c.query.filter === 'rejected' && c.query.category === 'car-rental')).toBe(true));
  });

  it('empty state when nothing was submitted', async () => {
    mockApi({ 'GET /marketplace/submissions': () => page([], { ...SUMMARY, total: 0, underReview: 0, approved: 0, rejected: 0, changesRequested: 0 }) });
    renderApp('/profile/submissions');
    expect(await screen.findByText("You haven't submitted anything yet")).toBeInTheDocument();
  });

  it('the profile shows the live counts and opens My Submissions', async () => {
    mockApi({ 'GET /marketplace/submissions': () => page(ALL), 'GET /notifications/unread-count': () => ok({ unread: 2 }) });
    renderApp('/profile');
    const card = await screen.findByRole('link', { name: /My Submissions/ });
    expect(card).toHaveAttribute('href', '/profile/submissions');
    await waitFor(() => expect(within(card).getByText('4')).toBeInTheDocument());
    expect(within(card).getByText('1 submission needs changes from you')).toBeInTheDocument();
    expect(screen.getByText('2 unread updates')).toBeInTheDocument();
  });
});

describe('Submission details', () => {
  it('shows the status, the admin feedback, what to do next and the steps', async () => {
    const changes = ALL[3];
    mockApi({
      'GET /marketplace/submissions/:id': () => ok(changes),
      'GET /marketplace/listings/:id': () => ok({ id: changes.id, title: changes.title, description: 'Shared room near campus.', price: 4000, priceUnit: 'month', listingType: 'rent', category: 'rooms', subcategory: 'single-rooms', status: 'changes_requested', reviewNote: 'Add the deposit', isMine: true, images: [], location: { area: 'Near campus' } }),
      'GET /marketplace/categories': () => ok({ categories: [], conditions: [], priceUnits: {}, declarations: {} }),
    });
    renderApp(`/profile/submissions/${changes.id}`);
    expect(await screen.findByText('What the admin asked you to change')).toBeInTheDocument();
    expect(screen.getAllByText('Add the deposit').length).toBeGreaterThan(0);
    expect(screen.getByText(/Edit your listing as asked/)).toBeInTheDocument();
    const steps = screen.getByRole('list', { name: 'Review progress' });
    expect(within(steps).getByText(/\(current step\)/)).toBeInTheDocument();
    expect(within(steps).getByText(/\(not yet\)/)).toBeInTheDocument();
    // Edit and resubmit are offered for changes requested.
    expect(await screen.findByRole('link', { name: /Edit/ })).toHaveAttribute('href', `/marketplace/listing/${changes.id}/edit`);
  });

  it("someone else's id shows an error, not a submission", async () => {
    mockApi({
      'GET /marketplace/submissions/:id': () => ({ status: 404, body: { success: false, error: { code: 'NOT_FOUND', message: 'Submission not found.' } } }),
      'GET /marketplace/listings/:id': () => ({ status: 404, body: { success: false, error: { code: 'NOT_FOUND', message: 'Listing not found.' } } }),
    });
    renderApp('/profile/submissions/6a00000000000000000000ff');
    await waitFor(() => expect(screen.queryByText('Current status')).toBeNull());
    expect(await screen.findByRole('button', { name: /Try again|Retry/i })).toBeInTheDocument();
  });
});

describe('Submission success screen', () => {
  it('shows the real status the server returns (not always "under review")', async () => {
    mockApi({ 'GET /marketplace/submissions/:id': () => ok(ALL[1]) });
    renderApp(`/marketplace/submitted/${ALL[1].id}`);
    expect(await screen.findByRole('heading', { name: 'Submission Successful!' })).toBeInTheDocument();
    expect(screen.queryByText('Waiting for Admin Approval')).toBeNull();
    expect(screen.getAllByText('Approved & published').length).toBeGreaterThan(0);
  });

  it('a draft never gets the tick: it opens the details instead', async () => {
    mockApi({
      'GET /marketplace/submissions/:id': () => ok(sub({ status: 'DRAFT', submittedAt: null })),
      'GET /marketplace/listings/:id': () => ok({ id: ALL[0].id, isMine: false, images: [] }),
    });
    const { router } = renderApp(`/marketplace/submitted/${ALL[0].id}`);
    await waitFor(() => expect(router.state.location.pathname).toBe(`/profile/submissions/${ALL[0].id}`));
    expect(screen.queryByRole('heading', { name: 'Submission Successful!' })).toBeNull();
  });

  it('if the submission cannot be read, there is no tick', async () => {
    mockApi({ 'GET /marketplace/submissions/:id': () => ({ status: 404, body: { success: false, error: { code: 'NOT_FOUND', message: 'no' } } }) });
    renderApp(`/marketplace/submitted/${ALL[0].id}`);
    expect(await screen.findByRole('button', { name: /Try again|Retry/i })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Submission Successful!' })).toBeNull();
  });
});

describe('Notifications', () => {
  it('lists updates in words, opens the submission and marks it read', async () => {
    const user = userEvent.setup();
    const { calls } = mockApi({
      'GET /notifications': () =>
        ok([{ id: 'n1', type: 'submission_approved', listingId: ALL[1].id, title: 'Redmi Note 12', category: 'product', read: false, createdAt: new Date().toISOString() }], { page: 1, limit: 20, total: 1, totalPages: 1, unread: 1 }),
      'POST /notifications/:id/read': () => ok({ id: 'n1', read: true }),
      'GET /marketplace/submissions/:id': () => ok(ALL[1]),
      'GET /marketplace/listings/:id': () => ok({ id: ALL[1].id, isMine: false, images: [] }),
    });
    const { router } = renderApp('/notifications');
    expect(await screen.findByText('Approved and live')).toBeInTheDocument();
    expect(screen.getByText(/Your marketplace listing has been approved/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Approved and live/ }));
    await waitFor(() => expect(router.state.location.pathname).toBe(`/profile/submissions/${ALL[1].id}`));
    expect(calls.some((c) => c.method === 'POST' && c.path === '/notifications/n1/read')).toBe(true);
  });

  it('the Home bell shows the unread count', async () => {
    mockApi({ 'GET /notifications/unread-count': () => ok({ unread: 3 }) });
    renderApp('/');
    expect(await screen.findByRole('link', { name: 'Notifications, 3 unread' })).toHaveAttribute('href', '/notifications');
  });
});
