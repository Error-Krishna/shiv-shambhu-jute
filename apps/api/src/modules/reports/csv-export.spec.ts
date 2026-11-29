import { describe, expect, it } from 'vitest';
import { sanitizeCsvCell } from './csv-export.helper';

describe('sanitizeCsvCell', () => {
  it('neutralizes spreadsheet formula injection prefixes and quotes commas/newlines', () => {
    expect(sanitizeCsvCell('=CMD("calc")')).toBe(`"'=CMD(""calc"")"`);
    expect(sanitizeCsvCell('+SUM(A1:A2)')).toBe(`"'+SUM(A1:A2)"`);
    expect(sanitizeCsvCell('-100')).toBe(`"'-100"`);
    expect(sanitizeCsvCell('@malicious')).toBe(`"'@malicious"`);
    expect(sanitizeCsvCell('Jute, Ltd.')).toBe(`"Jute, Ltd."`);
    expect(sanitizeCsvCell('Safe Text')).toBe('Safe Text');
  });
});
