import { describe, it, expect } from 'vitest';
import { loadEnv, EnvValidationError } from './env.js';
import { redactUri } from './db.js';

const valid = {
  NODE_ENV: 'development',
  PORT: '4000',
  MONGODB_URI: 'mongodb+srv://user:secret-pass@cluster.example.net/db',
  CLIENT_ORIGIN: 'http://localhost:5173, https://manatenali.in',
  JWT_SECRET: 'x'.repeat(40),
};

describe('env validation', () => {
  it('accepts a valid configuration and splits origins', () => {
    const env = loadEnv(valid);
    expect(env.PORT).toBe(4000);
    expect(env.CLIENT_ORIGINS).toEqual(['http://localhost:5173', 'https://manatenali.in']);
    expect(env.isProduction).toBe(false);
  });

  it('refuses to start when MONGODB_URI is missing', () => {
    const { MONGODB_URI: _omit, ...rest } = valid;
    expect(() => loadEnv(rest)).toThrow(EnvValidationError);
    expect(() => loadEnv(rest)).toThrow(/MONGODB_URI/);
  });

  it('rejects a non-mongodb URI without echoing its value', () => {
    const secretish = 'postgres://admin:SuperSecret123@host/db';
    let caught;
    try {
      loadEnv({ ...valid, MONGODB_URI: secretish });
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(EnvValidationError);
    expect(caught.message).toMatch(/MONGODB_URI/);
    expect(caught.message).not.toContain('SuperSecret123');
  });

  it('rejects malformed CLIENT_ORIGIN values', () => {
    expect(() => loadEnv({ ...valid, CLIENT_ORIGIN: 'localhost:5173/' })).toThrow(/CLIENT_ORIGIN/);
  });
});

describe('redactUri', () => {
  it('removes connection strings from error text', () => {
    const msg = 'failed to connect mongodb+srv://u:p@host/db?x=1 after 3 tries';
    expect(redactUri(msg)).toBe('failed to connect [redacted-uri] after 3 tries');
  });
});

describe('production rules (Step 10)', () => {
  const prod = { ...valid, NODE_ENV: 'production', CLIENT_ORIGIN: 'https://manatenali.in', APP_URL: 'https://manatenali.in', SMTP_HOST: 'smtp.example.invalid', EMAIL_FROM: 'ManaVignan <no-reply@manatenali.in>' };

  it('accepts an https production configuration with an optional Sentry DSN', () => {
    const env = loadEnv({ ...prod, COOKIE_DOMAIN: '.manatenali.in', SENTRY_DSN: 'https://abc@o1.ingest.sentry.io/1' });
    expect(env).toMatchObject({ isProduction: true, COOKIE_DOMAIN: '.manatenali.in', SENTRY_DSN: 'https://abc@o1.ingest.sentry.io/1' });
  });

  it('refuses http origins, a bad cookie domain or a local database in production - naming problems, never values', () => {
    const fail = (overrides) => {
      try {
        loadEnv({ ...prod, ...overrides });
      } catch (err) {
        expect(err).toBeInstanceOf(EnvValidationError);
        return err.message;
      }
      throw new Error('expected a validation error');
    };
    expect(fail({ CLIENT_ORIGIN: 'https://manatenali.in,http://localhost:5173' })).toMatch(/CLIENT_ORIGIN must use https/);
    expect(fail({ COOKIE_DOMAIN: 'not a domain' })).toMatch(/COOKIE_DOMAIN/);
    const local = fail({ MONGODB_URI: 'mongodb://localhost:27017/x' });
    expect(local).toMatch(/MONGODB_URI must not point at a local database/);
    expect(local).not.toMatch(/localhost:27017/);
    expect(fail({ SENTRY_DSN: 'http://insecure' })).toMatch(/SENTRY_DSN/);
    // email: links must be https, and sign-up cannot work without a mail server
    expect(fail({ APP_URL: 'http://manatenali.in' })).toMatch(/APP_URL \(or CLIENT_URL\) must be the https/);
    expect(fail({ APP_URL: '' })).toMatch(/APP_URL/);
    expect(fail({ SMTP_HOST: '' })).toMatch(/BREVO_API_KEY, RESEND_API_KEY or SMTP_HOST is required/);
    expect(fail({ EMAIL_FROM: '' })).toMatch(/EMAIL_FROM \(or RESEND_FROM_EMAIL\) is required/);
    expect(fail({ EMAIL_OUTBOX_DIR: 'tmp/outbox' })).toMatch(/EMAIL_OUTBOX_DIR is for local development only/);
    expect(fail({ EMAIL_FROM: 'Bad\r\nBcc: x@y.z <a@b.c>' })).toMatch(/EMAIL_FROM/);
    // the same values are fine outside production
    expect(loadEnv({ ...valid, MONGODB_URI: 'mongodb://localhost:27017/x' }).isProduction).toBe(false);
  });

  it('Campus Transport: the bus API address is optional, https in production, kept without a trailing slash', () => {
    expect(loadEnv(prod).TRANSPORT_API_URL).toBeUndefined();
    expect(loadEnv({ ...prod, TRANSPORT_API_URL: 'https://bus.example.in/api/' }).TRANSPORT_API_URL).toBe('https://bus.example.in/api');
    expect(() => loadEnv({ ...prod, TRANSPORT_API_URL: 'http://bus.example.in/api' })).toThrow(/TRANSPORT_API_URL must use https/);
    expect(() => loadEnv({ ...valid, TRANSPORT_API_URL: 'not a url' })).toThrow(/TRANSPORT_API_URL/);
    expect(loadEnv({ ...valid, TRANSPORT_API_URL: 'http://127.0.0.1:5077/api' }).TRANSPORT_API_URL).toBe('http://127.0.0.1:5077/api');
  });
});

describe('email links (APP_BASE_URL)', () => {
  it('uses APP_URL without a trailing slash, else the first allowed origin', () => {
    expect(loadEnv({ ...valid, APP_URL: 'https://app.example.in/' }).APP_BASE_URL).toBe('https://app.example.in');
    expect(loadEnv({ ...valid, CLIENT_ORIGIN: 'http://localhost:5173,http://localhost:4173' }).APP_BASE_URL).toBe('http://localhost:5173');
  });
});

describe('Resend (email provider)', () => {
  const prodResend = {
    ...valid,
    NODE_ENV: 'production',
    CLIENT_ORIGIN: 'https://manatenali.vercel.app',
    CLIENT_URL: 'https://manatenali.vercel.app/',
    RESEND_API_KEY: 're_test_only_not_a_real_key_0123',
    EMAIL_FROM: 'onboarding@resend.dev',
  };

  it('production starts with Resend and CLIENT_URL alone (no SMTP, no APP_URL)', () => {
    const env = loadEnv(prodResend);
    expect(env.EMAIL_PROVIDER).toBe('resend');
    expect(env.APP_BASE_URL).toBe('https://manatenali.vercel.app');
  });

  it('prefers Resend when both providers are set; APP_URL wins over CLIENT_URL', () => {
    const env = loadEnv({ ...prodResend, SMTP_HOST: 'smtp.example.invalid', APP_URL: 'https://app.example.in' });
    expect(env.EMAIL_PROVIDER).toBe('resend');
    expect(env.APP_BASE_URL).toBe('https://app.example.in');
    expect(loadEnv({ ...valid, SMTP_HOST: 'smtp.example.invalid' }).EMAIL_PROVIDER).toBe('smtp');
    expect(loadEnv(valid).EMAIL_PROVIDER).toBeNull();
  });

  it('refuses http reset links and a malformed key in production, never printing the key', () => {
    expect(() => loadEnv({ ...prodResend, CLIENT_URL: 'http://manatenali.vercel.app' })).toThrow(/APP_URL \(or CLIENT_URL\) must be the https/);
    let message = '';
    try {
      loadEnv({ ...prodResend, RESEND_API_KEY: 'sk_live_wrong_provider_secret' });
    } catch (err) {
      message = err.message;
    }
    expect(message).toMatch(/RESEND_API_KEY must be a Resend API key/);
    expect(message).not.toContain('sk_live_wrong_provider_secret');
  });
});
