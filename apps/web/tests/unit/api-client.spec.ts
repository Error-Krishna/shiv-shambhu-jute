import { describe, expect, it, vi } from 'vitest';
import { ApiClientError, apiFetch } from '@/lib/api-client';

describe('apiFetch', () => {
  it('sends credentials include and returns parsed JSON on success', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: () => Promise.resolve({ status: 'ok' }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const data = await apiFetch<{ status: string }>('/health/live');
    expect(data.status).toBe('ok');
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/health/live'),
      expect.objectContaining({ credentials: 'include' }),
    );
    vi.unstubAllGlobals();
  });

  it('throws ApiClientError with backend ApiErrorEnvelope details on failure', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      json: () =>
        Promise.resolve({
          statusCode: 401,
          code: 'INVALID_CREDENTIALS',
          message: 'Invalid email or password.',
          requestId: 'req-123',
          timestamp: '2026-11-29T10:00:00.000Z',
        }),
    });
    vi.stubGlobal('fetch', fetchMock);

    await expect(apiFetch('/auth/login', { method: 'POST' })).rejects.toBeInstanceOf(
      ApiClientError,
    );
    vi.unstubAllGlobals();
  });
});
