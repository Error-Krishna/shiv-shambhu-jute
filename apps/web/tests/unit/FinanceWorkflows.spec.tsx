import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DashboardOverview } from '@/features/reports/DashboardOverview';
import { SalesManager } from '@/features/sales/SalesManager';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/',
}));

const mockProfile = {
  id: 'owner-1',
  email: 'owner@jute.example',
  fullName: 'Owner',
  businessName: 'Shiv Shambhu Jute',
  isOwner: true,
  lastLoginAt: null,
  createdAt: '2026-11-29T00:00:00.000Z',
};

describe('DashboardOverview & SalesManager UI', () => {
  it('renders reconciled INR KPIs and explicitly marks Net Profit as Unavailable', async () => {
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url.includes('/owner-profile')) {
        return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(mockProfile) });
      }
      if (url.includes('/reports/dashboard')) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () =>
            Promise.resolve({
              fromDate: '2026-11-01',
              toDate: '2026-11-30',
              sales: {
                postedTotal: '3000.00',
                invoiceCount: 1,
                settledCollected: '1200.00',
                outstandingReceivables: '1800.00',
                overdueCount: 0,
              },
              purchases: {
                postedTotal: '1000.00',
                invoiceCount: 1,
                settledPaid: '400.00',
                outstandingPayables: '600.00',
                overdueCount: 0,
              },
              cashAndBankMovement: {
                inboundVerifiedTotal: '1500.00',
                outboundVerifiedTotal: '400.00',
                pendingChequeTotal: '0.00',
                unallocatedCustomerCredits: '300.00',
                unallocatedSupplierAdvances: '0.00',
                byMode: [{ mode: 'NEFT', inbound: '1500.00', outbound: '0.00' }],
              },
              expenses: {
                postedTotal: '2500.00',
                paidTotal: '1000.00',
                outstandingTotal: '1500.00',
                byCategory: [{ categoryId: 'c1', categoryName: 'Power', total: '2500.00' }],
              },
              bankReconciliation: {
                importedCount: 1,
                suggestedCount: 1,
                confirmedCount: 0,
                needsReviewCount: 0,
              },
              netProfit: {
                status: 'UNAVAILABLE',
                reason: 'Inventory valuation and COGS are outside MVP scope.',
              },
            }),
        });
      }
      return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve([]) });
    });

    vi.stubGlobal('fetch', fetchMock);
    render(<DashboardOverview />);

    expect(await screen.findByText(/Net Profit: Unavailable/i)).toBeInTheDocument();
    expect(screen.getByText(/3,000\.00/)).toBeInTheDocument();
    expect(
      screen.getByText(/Inventory valuation and COGS are outside MVP scope/i),
    ).toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  it('renders Sales invoice actions including PDF download and WhatsApp share for posted sales', async () => {
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url.includes('/owner-profile')) {
        return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(mockProfile) });
      }
      if (url.includes('/sales')) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () =>
            Promise.resolve({
              items: [
                {
                  id: 's-1',
                  customerId: 'cust-1',
                  customerName: 'Shop Buyer',
                  entryMode: 'APP_ENTRY',
                  invoiceNumber: 'INV/26-27/0001',
                  externalReference: null,
                  invoiceDate: '2026-11-21',
                  dueDate: '2026-12-01',
                  pricingMode: 'EXCLUSIVE',
                  supplyType: 'NO_GST',
                  status: 'POSTED',
                  taxableSubtotal: '3000.00',
                  cgstTotal: '0.00',
                  sgstTotal: '0.00',
                  igstTotal: '0.00',
                  freightCharges: '0.00',
                  otherCharges: '0.00',
                  roundOff: '0.00',
                  totalAmount: '3000.00',
                  settledAmount: '1200.00',
                  pendingClearingAmount: '0.00',
                  outstandingAmount: '1800.00',
                  derivedPaymentStatus: 'PARTIALLY_PAID',
                  isOverdue: false,
                  notes: null,
                  cancellationReason: null,
                  postedAt: '2026-11-21T10:00:00.000Z',
                  cancelledAt: null,
                  version: 2,
                  lines: [],
                  createdAt: '2026-11-21T09:00:00.000Z',
                  updatedAt: '2026-11-21T10:00:00.000Z',
                },
              ],
              meta: { page: 1, pageSize: 25, totalItems: 1, totalPages: 1 },
            }),
        });
      }
      if (url.includes('/parties') || url.includes('/catalog/items')) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () =>
            Promise.resolve({
              items: [],
              meta: { page: 1, pageSize: 100, totalItems: 0, totalPages: 1 },
            }),
        });
      }
      return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve([]) });
    });

    vi.stubGlobal('fetch', fetchMock);
    render(<SalesManager />);

    expect(await screen.findByText('INV/26-27/0001')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /download pdf/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /whatsapp/i })).toBeInTheDocument();
    vi.unstubAllGlobals();
  });
});
