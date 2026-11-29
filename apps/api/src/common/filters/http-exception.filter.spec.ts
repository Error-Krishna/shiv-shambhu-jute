import { type ArgumentsHost, HttpException, HttpStatus } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { AllExceptionsFilter } from './http-exception.filter';

describe('AllExceptionsFilter', () => {
  const createMockHost = (requestId = 'req-test-1') => {
    const json = vi.fn();
    const status = vi.fn(() => ({ json }));
    const response = { status };
    const request = { requestId, url: '/api/v1/test', method: 'GET' };

    const host = {
      switchToHttp: () => ({
        getResponse: () => response,
        getRequest: () => request,
      }),
    } as unknown as ArgumentsHost;

    return { host, status, json };
  };

  it('formats HttpException into standardized ApiErrorEnvelope', () => {
    const filter = new AllExceptionsFilter();
    const { host, status, json } = createMockHost('req-42');

    filter.catch(new HttpException('Bad input', HttpStatus.BAD_REQUEST), host);

    expect(status).toHaveBeenCalledWith(400);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        statusCode: 400,
        code: 'BAD_REQUEST',
        message: 'Bad input',
        requestId: 'req-42',
      }),
    );
  });

  it('hides internal error messages, SQL details, and stack traces for unhandled 500 errors', () => {
    const filter = new AllExceptionsFilter();
    const { host, status, json } = createMockHost('req-99');

    filter.catch(new Error('FATAL: password authentication failed for user "jute"'), host);

    expect(status).toHaveBeenCalledWith(500);
    const payload = json.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(payload.statusCode).toBe(500);
    expect(payload.code).toBe('INTERNAL_SERVER_ERROR');
    expect(payload.message).toBe('An unexpected error occurred.');
    expect(JSON.stringify(payload)).not.toContain('password authentication');
    expect(payload.requestId).toBe('req-99');
  });
});
