import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { ApiErrorEnvelope } from '@jute/contracts';
import type { Response } from 'express';
import type { RequestWithId } from '../middleware/request-id.middleware';

const STATUS_CODE_MAP: Record<number, string> = {
  [HttpStatus.BAD_REQUEST]: 'BAD_REQUEST',
  [HttpStatus.UNAUTHORIZED]: 'UNAUTHORIZED',
  [HttpStatus.FORBIDDEN]: 'FORBIDDEN',
  [HttpStatus.NOT_FOUND]: 'NOT_FOUND',
  [HttpStatus.CONFLICT]: 'CONFLICT',
  [HttpStatus.TOO_MANY_REQUESTS]: 'TOO_MANY_REQUESTS',
  [HttpStatus.SERVICE_UNAVAILABLE]: 'SERVICE_UNAVAILABLE',
};

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<RequestWithId>();
    const requestId = request.requestId ?? 'unknown';

    let statusCode = HttpStatus.INTERNAL_SERVER_ERROR;
    let code = 'INTERNAL_SERVER_ERROR';
    let message = 'An unexpected error occurred.';
    let details: string[] | undefined;

    if (exception instanceof HttpException) {
      statusCode = exception.getStatus();
      code = STATUS_CODE_MAP[statusCode] ?? `HTTP_${statusCode}`;
      const resBody = exception.getResponse();
      if (typeof resBody === 'string') {
        message = resBody;
      } else if (resBody && typeof resBody === 'object') {
        const record = resBody as Record<string, unknown>;
        if (typeof record.code === 'string') {
          code = record.code;
        }
        if (Array.isArray(record.message)) {
          message = 'Validation failed.';
          details = record.message.map(String);
        } else if (typeof record.message === 'string') {
          message = record.message;
        }
      }
    } else {
      const errorMessage = exception instanceof Error ? exception.message : 'Unknown error';
      this.logger.error({
        requestId,
        errName: exception instanceof Error ? exception.name : 'Error',
        errorMessage,
      });
    }

    const envelope: ApiErrorEnvelope = {
      statusCode,
      code,
      message,
      requestId,
      timestamp: new Date().toISOString(),
      ...(details ? { details } : {}),
    };

    response.status(statusCode).json(envelope);
  }
}
