import { describe, expect, it } from 'vitest';
import { PasswordService } from './password.service';

describe('PasswordService', () => {
  const service = new PasswordService();

  it('rejects weak passwords violating policy', () => {
    expect(() => service.validatePolicy('short1!A')).toThrow();
    expect(() => service.validatePolicy('alllowercase123!')).toThrow();
    expect(() => service.validatePolicy('ALLUPPERCASE123!')).toThrow();
    expect(() => service.validatePolicy('NoDigitsHere!!')).toThrow();
    expect(() => service.validatePolicy('NoSpecialChar123')).toThrow();
  });

  it('accepts strong passwords and hashes with Argon2id', async () => {
    const plain = 'JuteOwner#2026Strong!';
    expect(() => service.validatePolicy(plain)).not.toThrow();

    const hashed = await service.hash(plain);
    expect(hashed.startsWith('$argon2id$')).toBe(true);
    expect(hashed).not.toContain(plain);

    expect(await service.verify(hashed, plain)).toBe(true);
    expect(await service.verify(hashed, 'WrongPassword#2026!')).toBe(false);
  });

  it('produces deterministic 64-char SHA-256 hex digests and verifies timing-safe equality', () => {
    const token = service.generateOpaqueToken(32);
    expect(token).toHaveLength(64);
    const digestA = service.sha256(token);
    const digestB = service.sha256(token);
    expect(digestA).toHaveLength(64);
    expect(service.timingSafeEqualString(digestA, digestB)).toBe(true);
    expect(service.timingSafeEqualString(digestA, '0'.repeat(64))).toBe(false);
  });
});
