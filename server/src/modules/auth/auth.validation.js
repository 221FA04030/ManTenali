import { z } from 'zod';

const email = z.string().trim().toLowerCase().pipe(z.email('Enter a valid email address').max(254));

// Refused outright as new passwords (they pass the letter + number rule but are guessed first).
const COMMON_PASSWORDS = new Set([
  'password1', 'password12', 'password123', 'passw0rd', 'p@ssw0rd', 'abcd1234', 'abc12345', 'qwerty123',
  'qwerty12', '1q2w3e4r', '12345678a', 'a12345678', 'iloveyou1', 'welcome1', 'welcome123', 'admin123',
  'letmein1', 'india123', 'tenali123', 'manavignan1',
]);

/**
 * Rules for a NEW password (sign-up, reset). bcrypt only uses the first 72 bytes, so longer
 * passwords are rejected. Signing in still accepts any existing password.
 */
export const newPassword = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(72, 'Password must be at most 72 characters')
  .refine((v) => /\p{L}/u.test(v) && /\p{N}/u.test(v), 'Password must contain at least one letter and one number')
  .refine((v) => !COMMON_PASSWORDS.has(v.toLowerCase()), 'This password is too common. Choose another.');

// 32 random bytes, base64url: always 43 characters.
const linkToken = z.string().regex(/^[A-Za-z0-9_-]{43}$/, 'invalid_or_expired');

export const registerSchema = z.strictObject({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(80),
  email,
  password: newPassword,
  // The language the sign-up screen was in, so the verification email matches it.
  language: z.enum(['en', 'te']).optional(),
  // The Terms of Use and Privacy Policy must be accepted; the time is stored on the account.
  acceptTerms: z.literal(true, { error: 'You must accept the Terms of Use and Privacy Policy' }),
});

export const loginSchema = z.strictObject({
  email,
  password: z.string().min(1, 'Password is required').max(72),
  // "Remember me": false gives a session that ends with the browser (and within 12 h at most).
  remember: z.boolean().optional(),
});

export const googleSchema = z.strictObject({
  idToken: z.string().min(20).max(4096),
  remember: z.boolean().optional(),
});

export const forgotPasswordSchema = z.strictObject({ email });
export const tokenSchema = z.strictObject({ token: linkToken });
export const resetPasswordSchema = z.strictObject({ token: linkToken, password: newPassword });
