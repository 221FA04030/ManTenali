import { describe, it, expect } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderApp } from '../../../test/render.jsx';
import { mockApi, ok, sampleUser, ROLE_PERMISSIONS } from '../../../test/mockApi.js';

const as = (role, extra = {}) => () => ok(sampleUser({ id: 'me', role, name: 'Admin Me', roleName: role, ...extra }));
const page = (items) => ok(items, { page: 1, limit: 20, total: items.length, totalPages: 1 });

const ROLES = [
  { key: 'super_admin', name: 'Super Admin', description: 'Everything', permissions: ROLE_PERMISSIONS.super_admin, builtIn: true, userCount: 1 },
  { key: 'admin', name: 'Admin', description: 'Runs the app', permissions: ROLE_PERMISSIONS.admin, builtIn: true, userCount: 2 },
  { key: 'moderator', name: 'Moderator', description: 'Keeps it safe', permissions: ROLE_PERMISSIONS.moderator, builtIn: true, userCount: 0 },
  { key: 'owner', name: 'Business owner', description: 'Owns businesses', permissions: [], builtIn: true, userCount: 3 },
  { key: 'user', name: 'Regular user', description: 'Uses the app', permissions: [], builtIn: true, userCount: 40 },
];
const CATALOGUE = [
  { key: 'users', label: 'Users', permissions: [{ key: 'users.view' }, { key: 'users.manage' }, { key: 'roles.manage' }] },
  { key: 'content', label: 'Content', permissions: [{ key: 'news.manage' }] },
];
const person = (o = {}) => ({
  id: 'u2', name: 'Lakshmi', email: 'l@example.com', avatarUrl: null, role: 'user', status: 'active', signIn: ['google'],
  lastActiveAt: null, createdAt: '2026-11-01T00:00:00.000Z', ...o,
});

describe('admin console: access by permission', () => {
  it('regular users are refused the console', async () => {
    mockApi({ 'GET /auth/me': as('user') });
    renderApp('/admin');
    expect(await screen.findByText('Not allowed')).toBeInTheDocument();
  });

  it('the sidebar shows only the modules a role may use', async () => {
    mockApi({ 'GET /auth/me': as('content_manager'), 'GET /admin/overview': () => ({ status: 500, body: { success: false, error: { code: 'X', message: 'x' } } }) });
    renderApp('/admin');
    const nav = await screen.findByRole('navigation', { name: 'Admin navigation' });
    expect(within(nav).getAllByRole('link').map((a) => a.getAttribute('href'))).toContain('/admin/events');
    expect(within(nav).queryByRole('link', { name: 'News' })).toBeNull(); // Careers (news) was removed
    expect(within(nav).queryByRole('link', { name: 'All users' })).toBeNull();
    expect(within(nav).queryByRole('link', { name: 'Reported content' })).toBeNull();
    expect(within(nav).queryByRole('link', { name: 'Roles & permissions' })).toBeNull();
  });

  it('a screen outside the role is refused even by direct link', async () => {
    mockApi({ 'GET /auth/me': as('content_manager') });
    renderApp('/admin/users');
    expect((await screen.findAllByText('Not allowed')).length).toBeGreaterThan(0);
  });
});

describe('all users', () => {
  it('filters through the URL and the API, and suspends after a confirmation with a reason', async () => {
    const { calls } = mockApi({
      'GET /auth/me': as('admin'),
      'GET /admin/roles': () => ok(ROLES),
      'GET /admin/users': () => page([person(), person({ id: 'me', name: 'Admin Me', role: 'admin' })]),
      'PATCH /admin/users/u2': ({ body }) => ok(person(body)),
    });
    const { router } = renderApp('/admin/users');
    const user = userEvent.setup();
    const table = await screen.findByRole('table', { name: 'All users' });
    const row = (await within(table).findByRole('link', { name: 'Lakshmi' })).closest('tr');
    expect(within(row).getByText('Regular user')).toBeInTheDocument();
    const mine = within(table).getByRole('link', { name: 'Admin Me' }).closest('tr');
    expect(within(mine).queryByRole('button', { name: 'Suspend' })).toBeNull(); // never yourself

    await user.selectOptions(screen.getByLabelText('Role'), 'moderator');
    await waitFor(() => expect(router.state.location.search).toContain('role=moderator'));
    await waitFor(() => expect(calls.filter((c) => c.path === '/admin/users').at(-1).query).toMatchObject({ role: 'moderator' }));

    await user.click(within(row).getByRole('button', { name: 'Suspend' }));
    const dialog = await screen.findByRole('dialog', { name: 'Suspend Lakshmi?' });
    await user.type(within(dialog).getByLabelText('Reason (optional)'), 'Spam ads');
    await user.click(within(dialog).getByRole('button', { name: 'Suspend' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ status: 'blocked', reason: 'Spam ads' }));
  });
});

describe('role assignment', () => {
  it('offers only roles within my own permissions, shows what changes, and confirms', async () => {
    const { calls } = mockApi({
      'GET /auth/me': as('admin'),
      'GET /admin/roles': () => ok(ROLES),
      'GET /admin/users/u2': () => ok({ account: person(), counts: { posts: 1, comments: 0, listings: 0, reviews: 0, businesses: 0, reportsFiled: 0 }, content: { posts: [], listings: [], businesses: [] }, history: [] }),
      'PATCH /admin/users/u2': ({ body }) => ok(person(body)),
    });
    renderApp('/admin/users/u2');
    const user = userEvent.setup();
    const select = await screen.findByLabelText('Role to give');
    const options = within(select).getAllByRole('option').map((o) => o.value);
    expect(options).toContain('moderator');
    expect(options).not.toContain('super_admin'); // more than an admin has

    await user.selectOptions(select, 'moderator');
    expect(screen.getByText('Handle reports')).toBeInTheDocument(); // gained permission listed
    await user.click(screen.getByRole('button', { name: 'Review change' }));
    const dialog = await screen.findByRole('dialog', { name: 'Change the role of Lakshmi?' });
    expect(within(dialog).getByText(/From Regular user to Moderator/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Make Moderator' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ role: 'moderator' }));
  });

  it("shows the server's refusal in the dialog, not only as a toast", async () => {
    mockApi({
      'GET /auth/me': as('admin'),
      'GET /admin/roles': () => ok(ROLES),
      'GET /admin/users/u2': () => ok({ account: person(), counts: { posts: 0, comments: 0, listings: 0, reviews: 0, businesses: 0, reportsFiled: 0 }, content: { posts: [], listings: [], businesses: [] }, history: [] }),
      'PATCH /admin/users/u2': () => ({ status: 403, body: { success: false, error: { code: 'FORBIDDEN', message: 'You cannot give a role with more access than your own.' } } }),
    });
    renderApp('/admin/users/u2');
    const user = userEvent.setup();
    await user.selectOptions(await screen.findByLabelText('Role to give'), 'moderator');
    await user.click(screen.getByRole('button', { name: 'Review change' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Make Moderator' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('more access than your own');
  });

  it('deletes an account after a confirmation that lists what goes with it; sends the reason; back to the list', async () => {
    const { calls } = mockApi({
      'GET /auth/me': as('admin'),
      'GET /admin/roles': () => ok(ROLES),
      'GET /admin/users/u2': () => ok({ account: person(), counts: { posts: 3, comments: 2, listings: 1, reviews: 0, businesses: 0, reportsFiled: 0 }, content: { posts: [], listings: [], businesses: [] }, history: [] }),
      'DELETE /admin/users/u2': () => ok({ id: 'u2', deleted: true, removed: { posts: 3, comments: 2, listings: 1, reviews: 0 } }),
      'GET /admin/users': () => page([]),
    });
    const { router } = renderApp('/admin/users/u2');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Delete account' }));
    const dialog = await screen.findByRole('dialog', { name: "Delete Lakshmi's account?" });
    expect(dialog).toHaveTextContent('3 posts, 2 comments, 1 ads and 0 reviews');
    expect(calls.some((c) => c.method === 'DELETE')).toBe(false); // nothing until confirmed
    await user.type(within(dialog).getByLabelText(/Reason/), 'Spam account');
    await user.click(within(dialog).getByRole('button', { name: 'Delete permanently' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'DELETE')?.body).toEqual({ reason: 'Spam account' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/admin/users'));
  });

  it('cannot change your own role', async () => {
    mockApi({
      'GET /auth/me': as('admin'),
      'GET /admin/roles': () => ok(ROLES),
      'GET /admin/users/me': () => ok({ account: person({ id: 'me', role: 'admin' }), counts: { posts: 0, comments: 0, listings: 0, reviews: 0, businesses: 0, reportsFiled: 0 }, content: { posts: [], listings: [], businesses: [] }, history: [] }),
    });
    renderApp('/admin/users/me');
    expect(await screen.findByText(/You cannot change your own role/)).toBeInTheDocument();
    expect(screen.queryByLabelText('Role to give')).toBeNull();
  });
});

describe('roles and permissions', () => {
  it('shows the matrix; only roles.manage can create roles, with permissions they hold', async () => {
    const { calls } = mockApi({
      'GET /auth/me': as('super_admin'),
      'GET /admin/roles': () => ok(ROLES),
      'GET /admin/permissions': () => ok(CATALOGUE),
      'POST /admin/roles': ({ body }) => ({ status: 201, body: ok({ key: 'news_desk', builtIn: false, userCount: 0, ...body }) }),
    });
    renderApp('/admin/roles');
    const user = userEvent.setup();
    const matrix = await screen.findByRole('table', { name: 'Permission matrix' });
    const row = within(matrix).getByRole('rowheader', { name: /Manage roles/ }).closest('tr');
    expect(within(row).getAllByLabelText('Allowed')).toHaveLength(1); // Super Admin only
    expect(within(row).getAllByLabelText('Not allowed')).toHaveLength(2);

    await user.click(screen.getByRole('button', { name: 'New role' }));
    const dialog = await screen.findByRole('dialog', { name: 'New role' });
    await user.type(within(dialog).getByLabelText('Name'), 'News Desk');
    await user.click(within(dialog).getByLabelText(/Manage news/));
    await user.click(within(dialog).getByRole('button', { name: 'Create role' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'POST')?.body).toEqual({ name: 'News Desk', description: '', permissions: ['news.manage'] }));
  });

  it('an admin sees roles but cannot create them', async () => {
    mockApi({ 'GET /auth/me': as('admin'), 'GET /admin/roles': () => ok(ROLES), 'GET /admin/permissions': () => ok(CATALOGUE) });
    renderApp('/admin/roles');
    expect(await screen.findByRole('table', { name: 'Permission matrix' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'New role' })).toBeNull();
  });
});

describe('audit log', () => {
  it('lists access changes with who, what and whether it was refused', async () => {
    mockApi({
      'GET /auth/me': as('super_admin'),
      'GET /admin/roles': () => ok(ROLES),
      'GET /admin/audit': () =>
        page([
          { id: 'a1', actor: { id: 'me', name: 'Admin Me', role: 'super_admin' }, action: 'user.role_change', targetType: 'user', targetId: 'u2', targetLabel: 'Lakshmi', before: { role: 'user' }, after: { role: 'moderator' }, result: 'success', note: 'Helps', createdAt: '2026-12-01T05:00:00.000Z' },
          { id: 'a2', actor: { id: 'x', name: 'Ravi', role: 'admin' }, action: 'user.suspend', targetType: 'user', targetId: 'u9', targetLabel: 'Boss', before: { status: 'active' }, after: { status: 'blocked' }, result: 'denied', note: null, createdAt: '2026-12-01T04:00:00.000Z' },
        ]),
    });
    renderApp('/admin/audit');
    const table = await screen.findByRole('table', { name: 'Access changes' });
    const first = (await within(table).findByRole('link', { name: 'Lakshmi' })).closest('tr');
    expect(within(first).getByText('Role changed')).toBeInTheDocument();
    expect(within(first).getByText('Moderator')).toBeInTheDocument();
    expect(within(first).getByText('Done')).toBeInTheDocument();
    const second = within(table).getByRole('link', { name: 'Boss' }).closest('tr');
    expect(within(second).getByText('Refused')).toBeInTheDocument();
  });
});
