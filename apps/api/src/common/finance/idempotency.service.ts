import { ConflictException, Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { createHash } from 'node:crypto';
import { PrismaService } from '../../database/prisma.service';

@Injectable()
export class IdempotencyService {
  constructor(private readonly prisma: PrismaService) {}

  hashPayload(payload: unknown): string {
    return createHash('sha256')
      .update(JSON.stringify(payload ?? {}))
      .digest('hex');
  }

  async execute<T>(
    idempotencyKey: string | undefined,
    scope: string,
    payload: unknown,
    statusCode: number,
    work: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    if (!idempotencyKey || idempotencyKey.trim().length === 0) {
      return this.prisma.$transaction((tx) => work(tx));
    }

    const key = idempotencyKey.trim();
    const requestHash = this.hashPayload(payload);

    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.idempotencyRecord.findUnique({
        where: { idempotencyKey_scope: { idempotencyKey: key, scope } },
      });

      if (existing) {
        if (existing.requestHash !== requestHash) {
          throw new ConflictException({
            code: 'IDEMPOTENCY_KEY_CONFLICT',
            message: 'Idempotency-Key was already used with a different request payload.',
          });
        }
        return existing.responseBody as T;
      }

      const result = await work(tx);

      await tx.idempotencyRecord.create({
        data: {
          idempotencyKey: key,
          scope,
          requestHash,
          statusCode,
          responseBody: result as Prisma.InputJsonValue,
        },
      });

      return result;
    });
  }
}
