import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { computeBankDedupeFingerprint, parseBankStatementBuffer } from './bank-parser.helper';

describe('bank-parser.helper', () => {
  it('parses Indian bank CSV statements with Debit/Credit columns and DD/MM/YYYY dates', () => {
    const csv = [
      'Date,Narration,Ref No,Debit,Credit',
      '23/11/2026,NEFT CR-SHOP BUYER-9901,NEFT-9901,,1500.00',
      '24-11-2026,UPI/DR/WBSEDCL/EXP,UPI-EXP-99,850.50,',
      '2026-11-25,BANK CHARGES,,15.00,',
    ].join('\n');

    const parsed = parseBankStatementBuffer(Buffer.from(csv, 'utf8'), 'statement.csv', 'text/csv');

    expect(parsed.totalRows).toBe(3);
    expect(parsed.invalidRows).toHaveLength(0);
    expect(parsed.rows).toEqual([
      {
        rowNumber: 2,
        transactionDate: '2026-11-23',
        description: 'NEFT CR-SHOP BUYER-9901',
        referenceNo: 'NEFT-9901',
        direction: 'CREDIT',
        amount: '1500.00',
      },
      {
        rowNumber: 3,
        transactionDate: '2026-11-24',
        description: 'UPI/DR/WBSEDCL/EXP',
        referenceNo: 'UPI-EXP-99',
        direction: 'DEBIT',
        amount: '850.50',
      },
      {
        rowNumber: 4,
        transactionDate: '2026-11-25',
        description: 'BANK CHARGES',
        referenceNo: null,
        direction: 'DEBIT',
        amount: '15.00',
      },
    ]);
  });

  it('parses XLSX statements with signed amounts safely', () => {
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet([
      ['Transaction Date', 'Description', 'Reference', 'Amount'],
      ['2026-11-26', 'IMPS Collection', 'IMPS-77', '2400.00'],
      ['2026-11-27', 'Diesel Pump', 'POS-12', '-320.25'],
    ]);
    XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');
    const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;

    const parsed = parseBankStatementBuffer(
      buffer,
      'november.xlsx',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );

    expect(parsed.invalidRows).toHaveLength(0);
    expect(parsed.rows).toHaveLength(2);
    expect(parsed.rows[0]?.direction).toBe('CREDIT');
    expect(parsed.rows[0]?.amount).toBe('2400.00');
    expect(parsed.rows[1]?.direction).toBe('DEBIT');
    expect(parsed.rows[1]?.amount).toBe('320.25');
  });

  it('rejects spoofed binary executables masquerading as CSV', () => {
    expect(() =>
      parseBankStatementBuffer(
        Buffer.from('MZ\x90\x00\x03\x00\x00\x00', 'binary'),
        'evil.csv',
        'text/csv',
      ),
    ).toThrow();
  });

  it('produces stable dedupe fingerprints regardless of casing or extra spaces', () => {
    const a = computeBankDedupeFingerprint('acc-1', {
      transactionDate: '2026-11-23',
      description: '  NEFT CR   Shop Buyer ',
      referenceNo: 'neft-9901',
      direction: 'CREDIT',
      amount: '1500.00',
    });
    const b = computeBankDedupeFingerprint('acc-1', {
      transactionDate: '2026-11-23',
      description: 'neft cr shop buyer',
      referenceNo: 'NEFT-9901',
      direction: 'CREDIT',
      amount: '1500.00',
    });
    expect(a).toBe(b);
    expect(a).toHaveLength(64);
  });
});
