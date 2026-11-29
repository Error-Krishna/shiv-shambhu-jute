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

async function parseErrorEnvelope(response: Response): Promise<ApiErrorEnvelope> {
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
  return envelope;
}

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const { NEXT_PUBLIC_API_BASE_URL } = getWebEnv();
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;

  const headers = new Headers(init?.headers);
  const isFormData = typeof FormData !== 'undefined' && init?.body instanceof FormData;
  if (init?.body && !isFormData && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(`${NEXT_PUBLIC_API_BASE_URL}${normalizedPath}`, {
    ...init,
    credentials: 'include',
    headers,
  });

  if (!response.ok) {
    throw new ApiClientError(await parseErrorEnvelope(response));
  }

  return (await response.json()) as T;
}

export async function apiDownload(path: string, fallbackFilename: string): Promise<void> {
  const { NEXT_PUBLIC_API_BASE_URL } = getWebEnv();
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;

  const response = await fetch(`${NEXT_PUBLIC_API_BASE_URL}${normalizedPath}`, {
    method: 'GET',
    credentials: 'include',
  });

  if (!response.ok) {
    throw new ApiClientError(await parseErrorEnvelope(response));
  }

  const disposition = response.headers.get('Content-Disposition') ?? '';
  const match = /filename="([^"]+)"/.exec(disposition);
  const filename = match?.[1] ?? fallbackFilename;

  const blob = await response.blob();
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(objectUrl);
}
