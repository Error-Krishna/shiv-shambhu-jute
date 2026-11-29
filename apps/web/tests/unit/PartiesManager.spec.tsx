import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { PartiesManager } from '@/features/parties/PartiesManager';

const pushMock = vi.fn();
const replaceMock = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: pushMock, replace: replaceMock }),
  usePathname: () => '/parties',
}));

describe('PartiesManager', () => {
  it('renders parties list and displays duplicate warning before confirming create', async () => {
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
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
      if (url.includes('/parties/duplicates')) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () =>
            Promise.resolve([
              {
                party: {
                  id: 'p-1',
                  partyType: 'SUPPLIER',
                  name: 'Bengal Jute Mills',
                  phone: '9830011223',
                  email: null,
                  gstin: null,
                  billingAddress: null,
                  shippingAddress: null,
                  state: 'West Bengal',
                  notes: null,
                  isActive: true,
                  version: 1,
                  createdAt: '2026-11-29T00:00:00.000Z',
                  updatedAt: '2026-11-29T00:00:00.000Z',
                },
                reasons: ['MATCHING_PHONE', 'SIMILAR_NAME'],
              },
            ]),
        });
      }
      if (url.includes('/parties') && (!init?.method || init.method === 'GET')) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () =>
            Promise.resolve({
              items: [
                {
                  id: 'p-1',
                  partyType: 'SUPPLIER',
                  name: 'Bengal Jute Mills',
                  phone: '9830011223',
                  email: null,
                  gstin: null,
                  billingAddress: null,
                  shippingAddress: null,
                  state: 'West Bengal',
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

    render(<PartiesManager />);
    expect(await screen.findByText('Bengal Jute Mills')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/party name/i), {
      target: { value: 'Bengal Jute' },
    });
    fireEvent.change(screen.getByLabelText(/phone/i), {
      target: { value: '9830011223' },
    });
    fireEvent.click(screen.getByRole('button', { name: /check duplicates/i }));

    await waitFor(() => {
      expect(screen.getByText(/likely duplicate/i)).toBeInTheDocument();
    });

    vi.unstubAllGlobals();
  });
});
