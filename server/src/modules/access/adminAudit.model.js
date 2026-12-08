import mongoose from 'mongoose';

/** Sensitive account and access changes recorded in the admin audit log. */
export const ADMIN_AUDIT_ACTIONS = Object.freeze([
  'user.role_change',
  'user.suspend',
  'user.reactivate',
  'user.delete',
  'role.create',
  'role.update',
  'role.delete',
]);

/**
 * Admin audit log: who changed whose role, permissions or account status,
 * from what to what, and whether it was allowed. Written only by the server
 * (no API creates, edits or deletes entries); readable with audit.view.
 * Never holds passwords, tokens or other secrets: only role keys, permission
 * keys, status values and short names. Refused attempts are recorded too.
 */
const adminAuditSchema = new mongoose.Schema(
  {
    actorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, immutable: true },
    actorName: { type: String, trim: true, maxlength: 80, immutable: true },
    actorRole: { type: String, trim: true, maxlength: 40, immutable: true },
    action: { type: String, enum: ADMIN_AUDIT_ACTIONS, required: true, immutable: true },
    targetType: { type: String, enum: ['user', 'role'], required: true, immutable: true },
    targetId: { type: String, required: true, maxlength: 40, immutable: true },
    targetLabel: { type: String, trim: true, maxlength: 120, immutable: true },
    before: { type: mongoose.Schema.Types.Mixed, default: undefined, immutable: true },
    after: { type: mongoose.Schema.Types.Mixed, default: undefined, immutable: true },
    result: { type: String, enum: ['success', 'denied'], required: true, immutable: true },
    note: { type: String, trim: true, maxlength: 200, immutable: true },
    createdAt: { type: Date, default: Date.now, immutable: true },
  },
  { versionKey: false, strict: 'throw' },
);

adminAuditSchema.index({ createdAt: -1 });
adminAuditSchema.index({ targetType: 1, targetId: 1, createdAt: -1 });
adminAuditSchema.index({ actorId: 1, createdAt: -1 });
adminAuditSchema.index({ action: 1, createdAt: -1 });

export const AdminAudit = mongoose.models.AdminAudit ?? mongoose.model('AdminAudit', adminAuditSchema, 'admin_audit');
