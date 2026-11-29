import { BadRequestException } from '@nestjs/common';

const UNIT_CODE_REGEX = /^[a-z0-9_-]{1,24}$/;
const HSN_SAC_REGEX = /^\d{4,8}$/;
const DECIMAL_RATE_REGEX = /^\d{1,12}(\.\d{1,2})?$/;

export function normalizeUnitCode(rawCode: string): string {
  const normalized = rawCode.trim().toLowerCase();
  if (!UNIT_CODE_REGEX.test(normalized)) {
    throw new BadRequestException({
      code: 'INVALID_UNIT_CODE',
      message: 'Unit code must be 1–24 lowercase alphanumeric, dash, or underscore characters.',
    });
  }
  return normalized;
}

export function normalizeCatalogName(rawName: string): string {
  return rawName.trim().toLowerCase().replace(/\s+/g, ' ');
}

export function normalizeHsnSac(rawCode: string): string {
  const normalized = rawCode.trim();
  if (!HSN_SAC_REGEX.test(normalized)) {
    throw new BadRequestException({
      code: 'INVALID_HSN_SAC',
      message: 'HSN/SAC code must be 4 to 8 digits.',
    });
  }
  return normalized;
}

export function parseDecimalRateString(rawRate: string): string {
  const trimmed = rawRate.trim();
  if (!DECIMAL_RATE_REGEX.test(trimmed)) {
    throw new BadRequestException({
      code: 'INVALID_RATE',
      message: 'Reference rate must be a non-negative decimal with up to 2 decimal places.',
    });
  }
  const [wholePart, fracPart = ''] = trimmed.split('.');
  const normalizedWhole = wholePart.replace(/^0+(?=\d)/, '') || '0';
  return `${normalizedWhole}.${fracPart.padEnd(2, '0')}`;
}
