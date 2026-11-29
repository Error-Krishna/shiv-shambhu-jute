import { describe, expect, it } from 'vitest';
import { validateEnv } from './env.schema';

describe('validateEnv', () => {
  const validBase = {
    NODE_ENV: 'test',
    API_PORT: '4000',
    DATABASE_URL: 'postgresql://jute:jute_dev_only@localhost:5432/jute_test?schema=public',
    SESSION_SECRET: 'a-very-secure-session-secret-with-at-least-32-chars',
    CORS_ORIGINS: 'http://localhost:3000,https://app.example.com',
  };

  it('parses valid environment configuration with safe defaults', () => {
    const parsed = validateEnv(validBase);
    expect(parsed.NODE_ENV).toBe('test');
    expect(parsed.API_PORT).toBe(4000);
    expect(parsed.SESSION_COOKIE_NAME).toBe('jute_session');
    expect(parsed.SESSION_TTL_HOURS).toBe(12);
    expect(parsed.CORS_ORIGINS_LIST).toEqual(['http://localhost:3000', 'https://app.example.com']);
    expect(parsed.SWAGGER_ENABLED).toBe(false);
    expect(parsed.TRUST_PROXY).toBe(false);
  });

  it('throws when DATABASE_URL is missing or not postgresql', () => {
    expect(() => validateEnv({ ...validBase, DATABASE_URL: '' })).toThrow();
    expect(() => validateEnv({ ...validBase, DATABASE_URL: 'mysql://localhost/db' })).toThrow();
  });

  it('throws when SESSION_SECRET is shorter than 32 characters', () => {
    expect(() => validateEnv({ ...validBase, SESSION_SECRET: 'too-short' })).toThrow();
  });

  it('rejects wildcard CORS origin', () => {
    expect(() => validateEnv({ ...validBase, CORS_ORIGINS: '*' })).toThrow();
  });

  it('rejects OWNER_BOOTSTRAP_TOKEN shorter than 32 characters when provided', () => {
    expect(() => validateEnv({ ...validBase, OWNER_BOOTSTRAP_TOKEN: 'short-token' })).toThrow();
  });
});
