import { useQuery } from '@tanstack/react-query';
import { api } from '../../../lib/apiClient.js';
import { useAdminMutation } from '../api.js';

/** Admin console data: dashboard, users, roles and permissions, audit log. */
export const consoleKeys = {
  overview: (days) => ['admin', 'overview', days],
  users: (params) => ['admin', 'users', params],
  user: (id) => ['admin', 'user', id],
  roles: ['admin', 'roles'],
  permissions: ['admin', 'permissions'],
  audit: (params) => ['admin', 'audit', params],
  moderationAudit: (params) => ['admin', 'moderation-audit', params],
};

export const consoleApi = {
  overview: (days) => api.get('/admin/overview', { query: { days } }).then((r) => r.data),
  users: (query) => api.get('/admin/users', { query }),
  user: (id) => api.get(`/admin/users/${id}`).then((r) => r.data),
  updateUser: ({ id, ...body }) => api.patch(`/admin/users/${id}`, body).then((r) => r.data),
  removeUser: ({ id, reason }) => api.delete(`/admin/users/${id}`, { body: reason ? { reason } : {} }).then((r) => r.data),
  roles: () => api.get('/admin/roles').then((r) => r.data),
  permissions: () => api.get('/admin/permissions').then((r) => r.data),
  createRole: (body) => api.post('/admin/roles', body).then((r) => r.data),
  updateRole: ({ key, ...body }) => api.patch(`/admin/roles/${key}`, body).then((r) => r.data),
  deleteRole: (key) => api.delete(`/admin/roles/${key}`).then((r) => r.data),
  audit: (query) => api.get('/admin/audit', { query }),
  moderationAudit: (query) => api.get('/admin/moderation/audit', { query }),
};

const keep = (p) => p;
export const useOverview = (days = 30, enabled = true) =>
  useQuery({ queryKey: consoleKeys.overview(days), queryFn: () => consoleApi.overview(days), enabled, staleTime: 30_000, placeholderData: keep });
export const useConsoleUsers = (params) => useQuery({ queryKey: consoleKeys.users(params), queryFn: () => consoleApi.users(params), placeholderData: keep });
export const useConsoleUser = (id) => useQuery({ queryKey: consoleKeys.user(id), queryFn: () => consoleApi.user(id) });
export const useRoles = () => useQuery({ queryKey: consoleKeys.roles, queryFn: consoleApi.roles, staleTime: 60_000 });
export const usePermissionCatalogue = () => useQuery({ queryKey: consoleKeys.permissions, queryFn: consoleApi.permissions, staleTime: Infinity });
export const useAdminAudit = (params, enabled = true) =>
  useQuery({ queryKey: consoleKeys.audit(params), queryFn: () => consoleApi.audit(params), enabled, placeholderData: keep });
export const useModerationAudit = (params, enabled = true) =>
  useQuery({ queryKey: consoleKeys.moderationAudit(params), queryFn: () => consoleApi.moderationAudit(params), enabled, placeholderData: keep });

export const useUpdateUser = (options) => useAdminMutation(consoleApi.updateUser, options);
export const useRemoveUser = (options) => useAdminMutation(consoleApi.removeUser, options);
export const useCreateRole = (options) => useAdminMutation(consoleApi.createRole, options);
export const useUpdateRole = (options) => useAdminMutation(consoleApi.updateRole, options);
export const useDeleteRole = (options) => useAdminMutation(consoleApi.deleteRole, options);
