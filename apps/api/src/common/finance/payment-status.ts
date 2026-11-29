import type { DerivedPaymentStatus, DocumentStatus } from '@jute/contracts';
import Decimal from 'decimal.js';

export interface DerivePaymentSummaryInput {
  status: DocumentStatus;
  totalAmount: string;
  settledAmount: string;
  pendingClearingAmount: string;
  dueDate: string | null;
  todayIst?: string;
}

export interface DerivePaymentSummaryOutput {
  settledAmount: string;
  pendingClearingAmount: string;
  outstandingAmount: string;
  derivedPaymentStatus: DerivedPaymentStatus;
  isOverdue: boolean;
}

export function getTodayIstDateString(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

export function formatDateOnly(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function parseDateOnly(raw: string): Date {
  const trimmed = raw.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    throw new Error(`Invalid date-only format: ${raw}`);
  }
  return new Date(`${trimmed}T00:00:00.000Z`);
}

export function deriveInvoicePaymentSummary(
  input: DerivePaymentSummaryInput,
): DerivePaymentSummaryOutput {
  const total = new Decimal(input.totalAmount);
  const settled = new Decimal(input.settledAmount);
  const pendingClearing = new Decimal(input.pendingClearingAmount);

  if (input.status === 'CANCELLED') {
    return {
      settledAmount: settled.toFixed(2),
      pendingClearingAmount: pendingClearing.toFixed(2),
      outstandingAmount: '0.00',
      derivedPaymentStatus: 'CANCELLED',
      isOverdue: false,
    };
  }

  const rawOutstanding = total.minus(settled);
  const outstanding = rawOutstanding.isNegative() ? new Decimal(0) : rawOutstanding;

  let derivedPaymentStatus: DerivedPaymentStatus = 'UNPAID';
  if (settled.gt(0) && settled.lt(total)) {
    derivedPaymentStatus = 'PARTIALLY_PAID';
  } else if (settled.gte(total) && total.gt(0)) {
    derivedPaymentStatus = 'PAID';
  }

  const todayIst = input.todayIst ?? getTodayIstDateString();
  const isOverdue =
    input.status === 'POSTED' &&
    outstanding.gt(0) &&
    input.dueDate !== null &&
    input.dueDate < todayIst;

  return {
    settledAmount: settled.toFixed(2),
    pendingClearingAmount: pendingClearing.toFixed(2),
    outstandingAmount: outstanding.toFixed(2),
    derivedPaymentStatus,
    isOverdue,
  };
}
