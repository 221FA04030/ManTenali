import { z } from 'zod';
import { paginationFields } from '../../common/utils/pagination.js';
import { objectId } from '../../common/utils/validators.js';

export const updateMeSchema = z
  .strictObject({
    name: z.string().trim().min(2).max(80).optional(),
    avatarUrl: z.union([z.url({ protocol: /^https$/ }).max(500), z.literal(''), z.null()]).optional(),
    preferredArea: z.union([z.string().trim().max(80), z.null()]).optional(),
    language: z.enum(['en', 'te']).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'Nothing to update' });

/** A role key (built-in or custom); whether it exists is checked by the service. */
const roleKey = z.string().trim().regex(/^[a-z][a-z0-9_]{1,39}$/);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const adminListUsersQuery = z.strictObject({
  q: z.string().trim().max(100).optional(),
  role: roleKey.optional(),
  status: z.enum(['active', 'blocked']).optional(),
  joinedFrom: day.optional(),
  joinedTo: day.optional(),
  sort: z.enum(['newest', 'oldest', 'name', 'active']).optional(),
  ...paginationFields,
});

export const adminUpdateUserSchema = z
  .strictObject({
    role: roleKey.optional(),
    status: z.enum(['active', 'blocked']).optional(),
    reason: z.string().trim().max(200).optional(),
  })
  .refine((v) => v.role || v.status, { message: 'Provide role or status' });

export const idParams = z.strictObject({ id: objectId });

/** Admin: permanently remove an account (DELETE body; the reason goes to the audit log). */
export const adminRemoveUserSchema = z.strictObject({ reason: z.string().trim().max(200).optional() });
