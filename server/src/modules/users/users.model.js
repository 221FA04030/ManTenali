import mongoose from 'mongoose';
import { ROLES } from '../../config/constants.js';

export const USER_STATUS = Object.freeze({ ACTIVE: 'active', BLOCKED: 'blocked' });
export const LANGUAGES = Object.freeze(['en', 'te']);

// A one-time emailed link (verify email, reset password). Only a SHA-256 hash of the token is
// stored, so a database leak cannot be turned into working links.
const oneTimeLinkSchema = new mongoose.Schema(
  { tokenHash: { type: String, required: true }, expiresAt: { type: Date, required: true }, sentAt: { type: Date, required: true } },
  { _id: false },
);

/**
 * Whether the person has proved they own their email. Only an explicit `false` means
 * unverified: new email/password sign-ups. Accounts created before verification existed
 * have no value and count as verified, so nobody already signed up is locked out.
 */
export const isEmailVerified = (user) => user?.emailVerified !== false;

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
    emailVerified: { type: Boolean }, // see isEmailVerified
    emailVerifiedAt: { type: Date },
    emailVerification: { type: oneTimeLinkSchema, select: false },
    passwordReset: { type: oneTimeLinkSchema, select: false },
    passwordChangedAt: { type: Date },
    // When the person accepted the Terms of Use and Privacy Policy (sign-up, or first Google sign-in).
    termsAcceptedAt: { type: Date },
    // In every session token; raising it (password reset) signs the account out everywhere.
    sessionVersion: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true },
);

// Unique but sparse: Google-only users have no password; email users have no googleId.
userSchema.index({ email: 1 }, { unique: true, sparse: true });
userSchema.index({ googleId: 1 }, { unique: true, sparse: true });
userSchema.index({ role: 1, status: 1 });
userSchema.index({ createdAt: -1 });
userSchema.index({ lastActiveAt: -1 });
userSchema.index({ 'emailVerification.tokenHash': 1 }, { sparse: true });
userSchema.index({ 'passwordReset.tokenHash': 1 }, { sparse: true });

export const User = mongoose.models.User ?? mongoose.model('User', userSchema);
