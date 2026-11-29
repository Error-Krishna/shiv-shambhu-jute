import type { DerivedPaymentStatus, DocumentStatus } from '@jute/contracts';

const inrFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatInr(raw: string | number | null | undefined): string {
  if (raw === null || raw === undefined || raw === '') return inrFormatter.format(0);
  const num = typeof raw === 'number' ? raw : Number(raw);
  if (Number.isNaN(num)) return `₹${String(raw)}`;
  return inrFormatter.format(num);
}

export function getPaymentBadgeTone(
  status: DerivedPaymentStatus,
  isOverdue = false,
): 'success' | 'warning' | 'neutral' | 'danger' {
  if (isOverdue) return 'danger';
  if (status === 'PAID') return 'success';
  if (status === 'PARTIALLY_PAID') return 'warning';
  if (status === 'CANCELLED') return 'neutral';
  return 'danger';
}

export function getDocumentBadgeTone(
  status: DocumentStatus,
): 'success' | 'warning' | 'neutral' | 'danger' {
  if (status === 'POSTED') return 'success';
  if (status === 'DRAFT') return 'warning';
  return 'neutral';
}

export function todayDateInput(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}
