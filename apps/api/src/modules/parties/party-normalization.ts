import { BadRequestException } from '@nestjs/common';

const INDIAN_GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

export function normalizePartyName(rawName: string): string {
  return rawName
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizePhone(rawPhone: string): string {
  const trimmed = rawPhone.trim();
  const digitsOnly = trimmed.replace(/\D/g, '');
  if (digitsOnly.length < 7 || digitsOnly.length > 15) {
    throw new BadRequestException({
      code: 'INVALID_PHONE',
      message: 'Phone number must contain between 7 and 15 digits.',
    });
  }

  // Normalize standard Indian +91 / 0 prefixed 10-digit numbers for reliable duplicate detection
  if (digitsOnly.length === 12 && digitsOnly.startsWith('91')) {
    return digitsOnly.slice(2);
  }
  if (digitsOnly.length === 11 && digitsOnly.startsWith('0')) {
    return digitsOnly.slice(1);
  }
  return digitsOnly;
}

export function normalizeGstin(rawGstin: string): string {
  const normalized = rawGstin.trim().toUpperCase();
  if (!INDIAN_GSTIN_REGEX.test(normalized)) {
    throw new BadRequestException({
      code: 'INVALID_GSTIN',
      message: 'GSTIN must be a valid 15-character Indian GSTIN.',
    });
  }
  return normalized;
}
