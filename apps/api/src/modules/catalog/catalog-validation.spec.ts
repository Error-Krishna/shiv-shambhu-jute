import { BadRequestException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { normalizeHsnSac, normalizeUnitCode, parseDecimalRateString } from './catalog-validation';

describe('catalog-validation', () => {
  it('normalizes and validates unit codes', () => {
    expect(normalizeUnitCode('  KG ')).toBe('kg');
    expect(normalizeUnitCode('Bundle_50')).toBe('bundle_50');
    expect(() => normalizeUnitCode('invalid unit!')).toThrow(BadRequestException);
  });

  it('validates HSN/SAC codes when provided without guessing defaults', () => {
    expect(normalizeHsnSac(' 53071010 ')).toBe('53071010');
    expect(normalizeHsnSac('6305')).toBe('6305');
    expect(() => normalizeHsnSac('12')).toThrow(BadRequestException);
    expect(() => normalizeHsnSac('5307ABC')).toThrow(BadRequestException);
  });

  it('validates non-negative 2-decimal monetary rate strings without floating point', () => {
    expect(parseDecimalRateString('125')).toBe('125.00');
    expect(parseDecimalRateString(' 48.5 ')).toBe('48.50');
    expect(parseDecimalRateString('0.00')).toBe('0.00');
    expect(() => parseDecimalRateString('-10.00')).toThrow(BadRequestException);
    expect(() => parseDecimalRateString('12.345')).toThrow(BadRequestException);
    expect(() => parseDecimalRateString('abc')).toThrow(BadRequestException);
  });
});
