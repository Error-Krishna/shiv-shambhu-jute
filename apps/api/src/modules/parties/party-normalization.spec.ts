import { BadRequestException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { normalizeGstin, normalizePartyName, normalizePhone } from './party-normalization';

describe('party-normalization', () => {
  it('normalizes party names consistently by trimming, lowercasing, and removing punctuation', () => {
    expect(normalizePartyName('  Bengal   Jute Mills Pvt. Ltd.! ')).toBe(
      'bengal jute mills pvt ltd',
    );
    expect(normalizePartyName('M/s. Shree Ganesh & Co.')).toBe('ms shree ganesh co');
  });

  it('normalizes Indian and international phone numbers to comparable digit strings', () => {
    expect(normalizePhone('+91 98765-43210')).toBe('9876543210');
    expect(normalizePhone('09876543210')).toBe('9876543210');
    expect(normalizePhone('  (033) 2244-5566 ')).toBe('3322445566');
    expect(normalizePhone('+91 33 2244 5566')).toBe('3322445566');
    expect(() => normalizePhone('123')).toThrow(BadRequestException);
  });

  it('validates and uppercases 15-character Indian GSTINs', () => {
    expect(normalizeGstin(' 19aaacb1234c1z5 ')).toBe('19AAACB1234C1Z5');
    expect(() => normalizeGstin('INVALID-GSTIN')).toThrow(BadRequestException);
  });
});
