import type { ApiErrorEnvelope } from '@jute/contracts';
import { getWebEnv } from './env';

export class ApiClientError extends Error {
  readonly statusCode: number;
  readonly code: string;
  readonly requestId?: string;
  readonly details?: string[];

  constructor(envelope: ApiErrorEnvelope) {
    super(envelope.message);
    this.name = 'ApiClientError';
    this.statusCode = envelope.statusCode;
    this.code = envelope.code;
    this.requestId = envelope.requestId;
    this.details = envelope.details;
  }
}

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const { NEXT_PUBLIC_API_BASE_URL } = getWebEnv();
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;

  const headers = new Headers(init?.headers);
  if (init?.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(`${NEXT_PUBLIC_API_BASE_URL}${normalizedPath}`, {
    ...init,
    credentials: 'include',
    headers,
  });

  if (!response.ok) {
    let envelope: ApiErrorEnvelope = {
      statusCode: response.status,
      code: 'HTTP_ERROR',
      message: `Request failed with status ${response.status}`,
      requestId: 'unknown',
      timestamp: new Date().toISOString(),
    };
    try {
      envelope = (await response.json()) as ApiErrorEnvelope;
    } catch {
      // Keep fallback envelope if body is non-JSON
    }
    throw new ApiClientError(envelope);
  }

  return (await response.json()) as T;
}
