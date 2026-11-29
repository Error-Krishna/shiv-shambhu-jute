import { Injectable } from '@nestjs/common';
import type { AuditEventDto, PaginatedResponse } from '@jute/contracts';
import type { Prisma } from '@prisma/client';
import { redactSensitiveObject } from '../../common/logging/logger.config';
import { PrismaService } from '../../database/prisma.service';
import type { ListAuditEventsQueryDto } from './dto/list-audit-events.query.dto';

export interface RecordAuditInput {
  actorId?: string | null;
  actorType: 'OWNER' | 'SYSTEM' | 'ANONYMOUS';
  action: string;
  entityType: string;
  entityId?: string | null;
  requestId?: string | null;
  ipAddress?: string | null;
  metadata?: Record<string, unknown>;
  reason?: string | null;
}

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async record(
    tx: Prisma.TransactionClient | PrismaService,
    input: RecordAuditInput,
  ): Promise<void> {
    const safeMetadata = input.metadata ? redactSensitiveObject(input.metadata) : {};
    await tx.auditEvent.create({
      data: {
        actorId: input.actorId ?? null,
        actorType: input.actorType,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId ?? null,
        requestId: input.requestId ?? null,
        ipAddress: input.ipAddress ?? null,
        metadata: safeMetadata as Prisma.InputJsonValue,
        reason: input.reason ?? null,
      },
    });
  }

  async listEvents(query: ListAuditEventsQueryDto): Promise<PaginatedResponse<AuditEventDto>> {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 25;
    const where: Prisma.AuditEventWhereInput = {
      ...(query.action ? { action: query.action } : {}),
      ...(query.entityType ? { entityType: query.entityType } : {}),
    };

    const [totalItems, rows] = await Promise.all([
      this.prisma.auditEvent.count({ where }),
      this.prisma.auditEvent.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);

    return {
      items: rows.map((row) => ({
        id: row.id,
        actorId: row.actorId,
        actorType: row.actorType,
        action: row.action,
        entityType: row.entityType,
        entityId: row.entityId,
        requestId: row.requestId,
        ipAddress: row.ipAddress,
        metadata: (row.metadata ?? {}) as Record<string, unknown>,
        reason: row.reason,
        createdAt: row.createdAt.toISOString(),
      })),
      meta: {
        page,
        pageSize,
        totalItems,
        totalPages: Math.max(1, Math.ceil(totalItems / pageSize)),
      },
    };
  }
}
