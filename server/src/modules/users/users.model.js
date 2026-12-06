import mongoose from 'mongoose';
import { ROLES } from '../../config/constants.js';

export const USER_STATUS = Object.freeze({ ACTIVE: 'active', BLOCKED: 'blocked' });
export const LANGUAGES = Object.freeze(['en', 'te']);

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    email: { type: String, trim: true, lowercase: true, maxlength: 254 },
    phone: { type: String, trim: true, maxlength: 20 }, // optional, not used for login yet
    passwordHash: { type: String, select: false }, // absent for Google-only users
    googleId: { type: String },
    // A built-in role (modules/access/permissions.js) or a custom role key; checked on every write.
    role: { type: String, trim: true, maxlength: 40, match: /^[a-z][a-z0-9_]{1,39}$/, default: ROLES.USER },
    avatarUrl: { type: String, trim: true, maxlength: 500 },
    preferredArea: { type: String, trim: true, maxlength: 80 },
    language: { type: String, enum: LANGUAGES, default: 'en' },
    status: { type: String, enum: Object.values(USER_STATUS), default: USER_STATUS.ACTIVE },
    lastActiveAt: { type: Date }, // stamped at most hourly by authenticate
  },
  { timestamps: true },
);

// Unique but sparse: Google-only users have no password; email users have no googleId.
userSchema.index({ email: 1 }, { unique: true, sparse: true });
userSchema.index({ googleId: 1 }, { unique: true, sparse: true });
userSchema.index({ role: 1, status: 1 });
userSchema.index({ createdAt: -1 });
userSchema.index({ lastActiveAt: -1 });

export const User = mongoose.models.User ?? mongoose.model('User', userSchema);
