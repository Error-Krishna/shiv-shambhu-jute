import { describe, expect, it } from 'vitest';
import {
  computeDocumentTotals,
  computeIndianFinancialYear,
  computeLineTotals,
  formatInr,
} from './money';

describe('Financial decimal arithmetic (money.ts)', () => {
  it('computes GST-exclusive line totals with HALF_UP rounding and exact CGST+SGST split', () => {
    // 3 * 100.33 = 300.99, discount 0.99 -> taxable 300.00, 5% GST = 15.00 -> CGST 7.50, SGST 7.50
    const evenSplit = computeLineTotals({
      quantity: '3',
      unitRate: '100.33',
      discountAmount: '0.99',
      taxRatePercent: '5',
      pricingMode: 'EXCLUSIVE',
      supplyType: 'INTRA_STATE',
    });
    expect(evenSplit.taxableValue).toBe('300.00');
    expect(evenSplit.cgstAmount).toBe('7.50');
    expect(evenSplit.sgstAmount).toBe('7.50');
    expect(evenSplit.igstAmount).toBe('0.00');
    expect(evenSplit.lineTotal).toBe('315.00');

    // Odd paisa tax: 1 * 10.10 = 10.10, 5% = 0.505 -> HALF_UP = 0.51 -> CGST 0.26, SGST 0.25 (sum 0.51)
    const oddSplit = computeLineTotals({
      quantity: '1',
      unitRate: '10.10',
      discountAmount: '0',
      taxRatePercent: '5',
      pricingMode: 'EXCLUSIVE',
      supplyType: 'INTRA_STATE',
    });
    expect(oddSplit.taxableValue).toBe('10.10');
    expect(oddSplit.cgstAmount).toBe('0.26');
    expect(oddSplit.sgstAmount).toBe('0.25');
    expect(oddSplit.lineTotal).toBe('10.61');
  });

  it('computes GST-inclusive line totals so taxableValue + tax equals gross amount exactly', () => {
    // Gross = 1050.00 at 5% IGST -> taxable = 1050 / 1.05 = 1000.00, igst = 50.00
    const res = computeLineTotals({
      quantity: '10',
      unitRate: '105.00',
      discountAmount: '0',
      taxRatePercent: '5',
      pricingMode: 'INCLUSIVE',
      supplyType: 'INTER_STATE',
    });
    expect(res.taxableValue).toBe('1000.00');
    expect(res.igstAmount).toBe('50.00');
    expect(res.cgstAmount).toBe('0.00');
    expect(res.sgstAmount).toBe('0.00');
    expect(res.lineTotal).toBe('1050.00');
  });

  it('aggregates document totals including freight, other charges, and round-off without float drift', () => {
    const doc = computeDocumentTotals({
      lines: [
        {
          quantity: '2.5000',
          unitRate: '120.00',
          discountAmount: '0',
          taxRatePercent: '5',
        },
        {
          quantity: '1',
          unitRate: '99.90',
          discountAmount: '0',
          taxRatePercent: '12',
        },
      ],
      pricingMode: 'EXCLUSIVE',
      supplyType: 'INTER_STATE',
      freightCharges: '50.00',
      otherCharges: '10.00',
      roundOff: '-0.89',
    });

    // Line 1: 300.00 + 15.00 = 315.00
    // Line 2: 99.90 + 11.99 = 111.89
    // Totals: taxable 399.90, igst 26.99, freight 50.00, other 10.00, roundOff -0.89 -> 486.00
    expect(doc.taxableSubtotal).toBe('399.90');
    expect(doc.igstTotal).toBe('26.99');
    expect(doc.totalAmount).toBe('486.00');
  });

  it('computes Indian financial year (April-March default) and formats INR', () => {
    expect(computeIndianFinancialYear(new Date('2026-04-01T00:00:00Z'), 4)).toBe('2026-27');
    expect(computeIndianFinancialYear(new Date('2027-03-31T00:00:00Z'), 4)).toBe('2026-27');
    expect(computeIndianFinancialYear(new Date('2026-03-15T00:00:00Z'), 4)).toBe('2025-26');
    expect(formatInr('1234567.50')).toBe('₹12,34,567.50');
  });
});
