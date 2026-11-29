import { describe, expect, it } from 'vitest';
import { sanitizeRequestId } from './middleware/request-id.middleware';
import { redactSensitiveObject } from './logging/logger.config';

describe('sanitizeRequestId', () => {
  it('accepts valid correlation IDs', () => {
    expect(sanitizeRequestId('req-123_abc.xyz')).toBe('req-123_abc.xyz');
  });

  it('generates a new UUID when header is missing or unsafe', () => {
    const generated = sanitizeRequestId(undefined);
    expect(generated).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );

    const fromBadInput = sanitizeRequestId('bad\nheader<script>');
    expect(fromBadInput).not.toContain('\n');
    expect(fromBadInput).toMatch(/^[0-9a-f-]{36}$/i);
  });
});

describe('redactSensitiveObject', () => {
  it('redacts passwords, tokens, secrets, OTPs, PINs, and bank account numbers recursively', () => {
    const input = {
      email: 'owner@example.com',
      password: 'SuperSecretPassword123!',
      nested: {
        token: 'raw-token',
        accountNumber: '123456789012',
        otp: '999999',
        safeField: 'jute-bags',
      },
    };

    const output = redactSensitiveObject(input);
    expect(output.email).toBe('owner@example.com');
    expect(output.password).toBe('[REDACTED]');
    expect((output.nested as Record<string, unknown>).token).toBe('[REDACTED]');
    expect((output.nested as Record<string, unknown>).accountNumber).toBe('[REDACTED]');
    expect((output.nested as Record<string, unknown>).otp).toBe('[REDACTED]');
    expect((output.nested as Record<string, unknown>).safeField).toBe('jute-bags');
  });
});
