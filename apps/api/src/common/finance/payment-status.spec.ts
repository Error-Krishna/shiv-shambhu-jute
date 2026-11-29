import { describe, expect, it } from 'vitest';
import { deriveInvoicePaymentSummary } from './payment-status';

describe('deriveInvoicePaymentSummary', () => {
  it('derives UNPAID, PARTIALLY_PAID, PAID, and CANCELLED from settled allocations', () => {
    expect(
      deriveInvoicePaymentSummary({
        status: 'POSTED',
        totalAmount: '1000.00',
        settledAmount: '0.00',
        pendingClearingAmount: '200.00',
        dueDate: '2026-12-10',
        todayIst: '2026-11-29',
      }),
    ).toEqual({
      settledAmount: '0.00',
      pendingClearingAmount: '200.00',
      outstandingAmount: '1000.00',
      derivedPaymentStatus: 'UNPAID',
      isOverdue: false,
    });

    expect(
      deriveInvoicePaymentSummary({
        status: 'POSTED',
        totalAmount: '1000.00',
        settledAmount: '400.00',
        pendingClearingAmount: '0.00',
        dueDate: '2026-11-20',
        todayIst: '2026-11-29',
      }),
    ).toEqual({
      settledAmount: '400.00',
      pendingClearingAmount: '0.00',
      outstandingAmount: '600.00',
      derivedPaymentStatus: 'PARTIALLY_PAID',
      isOverdue: true,
    });

    expect(
      deriveInvoicePaymentSummary({
        status: 'POSTED',
        totalAmount: '1000.00',
        settledAmount: '1000.00',
        pendingClearingAmount: '0.00',
        dueDate: '2026-11-20',
        todayIst: '2026-11-29',
      }),
    ).toEqual({
      settledAmount: '1000.00',
      pendingClearingAmount: '0.00',
      outstandingAmount: '0.00',
      derivedPaymentStatus: 'PAID',
      isOverdue: false,
    });

    expect(
      deriveInvoicePaymentSummary({
        status: 'CANCELLED',
        totalAmount: '1000.00',
        settledAmount: '0.00',
        pendingClearingAmount: '0.00',
        dueDate: '2026-11-20',
        todayIst: '2026-11-29',
      }),
    ).toEqual({
      settledAmount: '0.00',
      pendingClearingAmount: '0.00',
      outstandingAmount: '0.00',
      derivedPaymentStatus: 'CANCELLED',
      isOverdue: false,
    });
  });
});
