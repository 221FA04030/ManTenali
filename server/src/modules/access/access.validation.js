import { z } from 'zod';
import { paginationFields } from '../../common/utils/pagination.js';
import { objectId } from '../../common/utils/validators.js';
import { PERMISSIONS } from './permissions.js';
import { ADMIN_AUDIT_ACTIONS } from './adminAudit.model.js';

const permissionList = z.array(z.enum(PERMISSIONS)).max(PERMISSIONS.length);

export const roleKeyParams = z.strictObject({ key: z.string().regex(/^[a-z][a-z0-9_]{1,39}$/) });

export const createRoleSchema = z.strictObject({
  name: z.string().trim().min(2).max(40),
  description: z.string().trim().max(200).optional(),
  permissions: permissionList,
});

export const updateRoleSchema = z
  .strictObject({
    name: z.string().trim().min(2).max(40).optional(),
    description: z.string().trim().max(200).optional(),
    permissions: permissionList.optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'Nothing to update' });

export const auditListQuery = z.strictObject({
  action: z.enum(ADMIN_AUDIT_ACTIONS).optional(),
  targetType: z.enum(['user', 'role']).optional(),
  targetId: z.string().max(40).optional(),
  actorId: objectId.optional(),
  ...paginationFields,
});

export const overviewQuery = z.strictObject({ days: z.coerce.number().int().min(7).max(90).optional() });
