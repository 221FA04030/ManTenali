import mongoose from 'mongoose';
import { PERMISSIONS } from './permissions.js';

/**
 * Custom roles made by a Super Admin. Built-in roles are not stored here (they
 * live in permissions.js, so they cannot be edited through the API).
 */
const roleSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, trim: true, maxlength: 40, match: /^[a-z][a-z0-9_]{1,39}$/ },
    name: { type: String, required: true, trim: true, maxlength: 40 },
    description: { type: String, trim: true, maxlength: 200, default: '' },
    permissions: { type: [{ type: String, enum: PERMISSIONS }], default: [] },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true, versionKey: false, strict: 'throw' },
);

roleSchema.index({ key: 1 }, { unique: true });
roleSchema.index({ name: 1 }, { unique: true, collation: { locale: 'en', strength: 2 } });

export const Role = mongoose.models.Role ?? mongoose.model('Role', roleSchema, 'roles');
