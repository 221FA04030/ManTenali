import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { resetEnvCache } from '../../config/env.js';

const verifyIdToken = vi.fn();
vi.mock('google-auth-library', () => ({
  OAuth2Client: vi.fn(function OAuth2Client() {
    this.verifyIdToken = verifyIdToken;
  }),
}));
const { verifyGoogleIdToken } = await import('./googleAuth.js');

describe('verifyGoogleIdToken', () => {
  beforeEach(() => {
    process.env.GOOGLE_CLIENT_ID = 'our-client.apps.googleusercontent.com';
    resetEnvCache();
    verifyIdToken.mockReset();
  });
  afterEach(() => {
    delete process.env.GOOGLE_CLIENT_ID;
    resetEnvCache();
  });

  it('always checks the token against our own client id (audience), and maps the identity', async () => {
    verifyIdToken.mockResolvedValue({
      getPayload: () => ({ sub: 'g1', email: 'a@gmail.com', email_verified: true, name: 'A', picture: 'https://x/y.png' }),
    });
    await expect(verifyGoogleIdToken('t'.repeat(40))).resolves.toEqual({
      googleId: 'g1', email: 'a@gmail.com', emailVerified: true, name: 'A', picture: 'https://x/y.png',
    });
    expect(verifyIdToken).toHaveBeenCalledWith({ idToken: 't'.repeat(40), audience: 'our-client.apps.googleusercontent.com' });
  });

  it('an unverified email claim is passed on as unverified (string "true" is not trusted)', async () => {
    verifyIdToken.mockResolvedValue({ getPayload: () => ({ sub: 'g1', email: 'a@gmail.com', email_verified: 'true' }) });
    expect((await verifyGoogleIdToken('t'.repeat(40))).emailVerified).toBe(false);
  });

  it('a wrong audience, expired, badly signed or subject-less token is refused with 401', async () => {
    verifyIdToken.mockRejectedValueOnce(new Error('Wrong recipient, payload audience != requiredAudience'));
    await expect(verifyGoogleIdToken('t'.repeat(40))).rejects.toMatchObject({ status: 401 });
    verifyIdToken.mockRejectedValueOnce(new Error('Token used too late'));
    await expect(verifyGoogleIdToken('t'.repeat(40))).rejects.toMatchObject({ status: 401 });
    verifyIdToken.mockResolvedValueOnce({ getPayload: () => ({ email: 'a@gmail.com' }) });
    await expect(verifyGoogleIdToken('t'.repeat(40))).rejects.toMatchObject({ status: 401 });
  });

  it('is switched off (503) when no client id is configured', async () => {
    delete process.env.GOOGLE_CLIENT_ID;
    resetEnvCache();
    await expect(verifyGoogleIdToken('t'.repeat(40))).rejects.toMatchObject({ status: 503 });
  });
});
