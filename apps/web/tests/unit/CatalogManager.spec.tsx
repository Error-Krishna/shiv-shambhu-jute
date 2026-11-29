import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { CatalogManager } from '@/features/catalog/CatalogManager';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/catalog',
}));

describe('CatalogManager', () => {
  it('renders units and catalogue items without any inventory or stock inputs', async () => {
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url.includes('/owner-profile')) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () =>
            Promise.resolve({
              id: 'owner-1',
              email: 'owner@jute.example',
              fullName: 'Owner',
              businessName: 'Shiv Shambhu Jute',
              isOwner: true,
              lastLoginAt: null,
              createdAt: '2026-11-29T00:00:00.000Z',
            }),
        });
      }
      if (url.includes('/catalog/units')) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () =>
            Promise.resolve([
              {
                id: 'u-1',
                code: 'kg',
                name: 'Kilogram',
                isActive: true,
                createdAt: '2026-11-29T00:00:00.000Z',
                updatedAt: '2026-11-29T00:00:00.000Z',
              },
            ]),
        });
      }
      if (url.includes('/catalog/items')) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () =>
            Promise.resolve({
              items: [
                {
                  id: 'i-1',
                  kind: 'RAW_MATERIAL',
                  name: 'Raw Jute Twine',
                  skuCode: 'TWINE-01',
                  unitId: 'u-1',
                  unit: { id: 'u-1', code: 'kg', name: 'Kilogram' },
                  hsnSacCode: '53071010',
                  referenceRate: '145.00',
                  isPurchasable: true,
                  isSalable: false,
                  notes: null,
                  isActive: true,
                  version: 1,
                  createdAt: '2026-11-29T00:00:00.000Z',
                  updatedAt: '2026-11-29T00:00:00.000Z',
                },
              ],
              meta: { page: 1, pageSize: 25, totalItems: 1, totalPages: 1 },
            }),
        });
      }
      return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({}) });
    });

    vi.stubGlobal('fetch', fetchMock);
    render(<CatalogManager />);

    expect(await screen.findByText('Raw Jute Twine')).toBeInTheDocument();
    expect(screen.getAllByText('Kilogram (kg)').length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByLabelText(/stock|warehouse|opening balance/i)).not.toBeInTheDocument();

    vi.unstubAllGlobals();
  });
});
