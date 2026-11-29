import { Injectable, NotFoundException } from '@nestjs/common';
import type { OwnerProfileDto } from '@jute/contracts';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import type { RequestMetadata } from '../auth/auth.service';
import type { UpdateOwnerProfileDto } from './dto/update-owner-profile.dto';

@Injectable()
export class OwnerProfileService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async getProfile(accountId: string): Promise<OwnerProfileDto> {
    const account = await this.prisma.ownerAccount.findUnique({
      where: { id: accountId },
    });
    if (!account) {
      throw new NotFoundException({
        code: 'OWNER_NOT_FOUND',
        message: 'Owner account not found.',
      });
    }

    return {
      id: account.id,
      email: account.email,
      fullName: account.fullName,
      businessName: account.businessName,
      isOwner: account.isOwner,
      lastLoginAt: account.lastLoginAt ? account.lastLoginAt.toISOString() : null,
      createdAt: account.createdAt.toISOString(),
    };
  }

  async updateProfile(
    accountId: string,
    dto: UpdateOwnerProfileDto,
    meta: RequestMetadata,
  ): Promise<OwnerProfileDto> {
    const updated = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.ownerAccount.findUnique({ where: { id: accountId } });
      if (!existing) {
        throw new NotFoundException({
          code: 'OWNER_NOT_FOUND',
          message: 'Owner account not found.',
        });
      }

      const saved = await tx.ownerAccount.update({
        where: { id: accountId },
        data: {
          ...(dto.fullName !== undefined ? { fullName: dto.fullName.trim() } : {}),
          ...(dto.businessName !== undefined
            ? { businessName: dto.businessName.trim() || null }
            : {}),
        },
      });

      await this.auditService.record(tx, {
        actorId: accountId,
        actorType: 'OWNER',
        action: 'OWNER_PROFILE_UPDATED',
        entityType: 'OwnerAccount',
        entityId: accountId,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
        metadata: {
          before: { fullName: existing.fullName, businessName: existing.businessName },
          after: { fullName: saved.fullName, businessName: saved.businessName },
        },
      });

      return saved;
    });

    return {
      id: updated.id,
      email: updated.email,
      fullName: updated.fullName,
      businessName: updated.businessName,
      isOwner: updated.isOwner,
      lastLoginAt: updated.lastLoginAt ? updated.lastLoginAt.toISOString() : null,
      createdAt: updated.createdAt.toISOString(),
    };
  }
}
