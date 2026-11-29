import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type {
  DuplicateMatchReason,
  PaginatedResponse,
  PartyDto,
  PartyDuplicateMatchDto,
} from '@jute/contracts';
import type { Party, Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import type { RequestMetadata } from '../auth/auth.service';
import type {
  CreatePartyDto,
  FindDuplicatePartiesQueryDto,
  ListPartiesQueryDto,
  UpdatePartyDto,
} from './dto/parties.dto';
import { normalizeGstin, normalizePartyName, normalizePhone } from './party-normalization';

@Injectable()
export class PartiesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async findDuplicates(query: FindDuplicatePartiesQueryDto): Promise<PartyDuplicateMatchDto[]> {
    const normName = query.name?.trim() ? normalizePartyName(query.name) : undefined;
    const normPhone = query.phone?.trim() ? normalizePhone(query.phone) : undefined;
    const normGstin = query.gstin?.trim() ? normalizeGstin(query.gstin) : undefined;

    const orClauses: Prisma.PartyWhereInput[] = [];
    if (normGstin) {
      orClauses.push({ gstin: normGstin });
    }
    if (normPhone) {
      orClauses.push({ normalizedPhone: normPhone });
    }
    if (normName && normName.length >= 3) {
      orClauses.push({ normalizedName: { contains: normName } });
    }

    if (orClauses.length === 0) {
      return [];
    }

    const candidates = await this.prisma.party.findMany({
      where: {
        ...(query.excludeId ? { id: { not: query.excludeId } } : {}),
        OR: orClauses,
      },
      take: 20,
      orderBy: { name: 'asc' },
    });

    const matches: PartyDuplicateMatchDto[] = [];
    for (const candidate of candidates) {
      const reasons: DuplicateMatchReason[] = [];
      if (normGstin && candidate.gstin === normGstin) {
        reasons.push('EXACT_GSTIN');
      }
      if (normPhone && candidate.normalizedPhone === normPhone) {
        reasons.push('MATCHING_PHONE');
      }
      if (
        normName &&
        normName.length >= 3 &&
        (candidate.normalizedName === normName ||
          candidate.normalizedName.includes(normName) ||
          normName.includes(candidate.normalizedName))
      ) {
        reasons.push('SIMILAR_NAME');
      }
      if (reasons.length > 0) {
        matches.push({ party: this.toDto(candidate), reasons });
      }
    }

    return matches.sort((a, b) => b.reasons.length - a.reasons.length);
  }

  async create(dto: CreatePartyDto, actorId: string, meta: RequestMetadata): Promise<PartyDto> {
    const name = dto.name.trim();
    const normalizedName = normalizePartyName(name);
    const phone = dto.phone?.trim() || null;
    const normalizedPhone = phone ? normalizePhone(phone) : null;
    const email = dto.email?.trim().toLowerCase() || null;
    const gstin = dto.gstin?.trim() ? normalizeGstin(dto.gstin) : null;

    if (!dto.confirmCreateDuplicate) {
      const duplicates = await this.findDuplicates({
        name,
        phone: phone ?? undefined,
        gstin: gstin ?? undefined,
      });
      if (duplicates.length > 0) {
        throw new ConflictException({
          code: 'POTENTIAL_DUPLICATE_PARTY',
          message:
            'Likely duplicate party records found. Reuse an existing party or explicitly confirm creation.',
          details: duplicates.map(
            (d) => `${d.party.name} (${d.party.id}) matched on: ${d.reasons.join(', ')}`,
          ),
        });
      }
    }

    const created = await this.prisma.$transaction(async (tx) => {
      const row = await tx.party.create({
        data: {
          partyType: dto.partyType,
          name,
          normalizedName,
          phone,
          normalizedPhone,
          email,
          gstin,
          billingAddress: dto.billingAddress?.trim() || null,
          shippingAddress: dto.shippingAddress?.trim() || null,
          state: dto.state?.trim() || null,
          notes: dto.notes?.trim() || null,
        },
      });

      await this.auditService.record(tx, {
        actorId,
        actorType: 'OWNER',
        action: 'PARTY_CREATED',
        entityType: 'Party',
        entityId: row.id,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
        metadata: {
          partyType: row.partyType,
          name: row.name,
          gstin: row.gstin,
          duplicateOverride: Boolean(dto.confirmCreateDuplicate),
        },
      });

      return row;
    });

    return this.toDto(created);
  }

  async list(query: ListPartiesQueryDto): Promise<PaginatedResponse<PartyDto>> {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 25;

    const where: Prisma.PartyWhereInput = {
      ...(query.includeInactive ? {} : { isActive: true }),
    };

    if (query.partyType === 'SUPPLIER') {
      where.partyType = { in: ['SUPPLIER', 'BOTH'] };
    } else if (query.partyType === 'CUSTOMER') {
      where.partyType = { in: ['CUSTOMER', 'BOTH'] };
    } else if (query.partyType === 'BOTH') {
      where.partyType = 'BOTH';
    }

    if (query.search?.trim()) {
      const term = query.search.trim();
      const normSearch = normalizePartyName(term);
      const upperSearch = term.toUpperCase();
      where.OR = [
        { name: { contains: term, mode: 'insensitive' } },
        ...(normSearch ? [{ normalizedName: { contains: normSearch } }] : []),
        { phone: { contains: term } },
        { gstin: { contains: upperSearch } },
      ];
    }

    const orderBy: Prisma.PartyOrderByWithRelationInput =
      query.sortBy === 'createdAt' ? { createdAt: query.sortOrder } : { name: query.sortOrder };

    const [totalItems, rows] = await Promise.all([
      this.prisma.party.count({ where }),
      this.prisma.party.findMany({
        where,
        orderBy,
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);

    return {
      items: rows.map((row) => this.toDto(row)),
      meta: {
        page,
        pageSize,
        totalItems,
        totalPages: Math.max(1, Math.ceil(totalItems / pageSize)),
      },
    };
  }

  async getById(id: string): Promise<PartyDto> {
    const row = await this.prisma.party.findUnique({ where: { id } });
    if (!row) {
      throw new NotFoundException({
        code: 'PARTY_NOT_FOUND',
        message: 'Party not found.',
      });
    }
    return this.toDto(row);
  }

  async update(
    id: string,
    dto: UpdatePartyDto,
    actorId: string,
    meta: RequestMetadata,
  ): Promise<PartyDto> {
    const updated = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.party.findUnique({ where: { id } });
      if (!existing) {
        throw new NotFoundException({
          code: 'PARTY_NOT_FOUND',
          message: 'Party not found.',
        });
      }

      if (dto.expectedVersion !== undefined && dto.expectedVersion !== existing.version) {
        throw new ConflictException({
          code: 'VERSION_CONFLICT',
          message: 'Party record was modified by another request. Refresh and try again.',
        });
      }

      const nextName = dto.name !== undefined ? dto.name.trim() : existing.name;
      const nextNormalizedName = normalizePartyName(nextName);
      const nextPhone =
        dto.phone !== undefined ? (dto.phone ? dto.phone.trim() : null) : existing.phone;
      const nextNormalizedPhone = nextPhone ? normalizePhone(nextPhone) : null;
      const nextGstin =
        dto.gstin !== undefined
          ? dto.gstin?.trim()
            ? normalizeGstin(dto.gstin)
            : null
          : existing.gstin;

      const saved = await tx.party.update({
        where: { id },
        data: {
          ...(dto.partyType !== undefined ? { partyType: dto.partyType } : {}),
          name: nextName,
          normalizedName: nextNormalizedName,
          phone: nextPhone,
          normalizedPhone: nextNormalizedPhone,
          ...(dto.email !== undefined
            ? { email: dto.email ? dto.email.trim().toLowerCase() : null }
            : {}),
          gstin: nextGstin,
          ...(dto.billingAddress !== undefined
            ? { billingAddress: dto.billingAddress?.trim() || null }
            : {}),
          ...(dto.shippingAddress !== undefined
            ? { shippingAddress: dto.shippingAddress?.trim() || null }
            : {}),
          ...(dto.state !== undefined ? { state: dto.state?.trim() || null } : {}),
          ...(dto.notes !== undefined ? { notes: dto.notes?.trim() || null } : {}),
          version: { increment: 1 },
        },
      });

      await this.auditService.record(tx, {
        actorId,
        actorType: 'OWNER',
        action: 'PARTY_UPDATED',
        entityType: 'Party',
        entityId: saved.id,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
        metadata: {
          before: { name: existing.name, partyType: existing.partyType, gstin: existing.gstin },
          after: { name: saved.name, partyType: saved.partyType, gstin: saved.gstin },
        },
      });

      return saved;
    });

    return this.toDto(updated);
  }

  async setActiveState(
    id: string,
    isActive: boolean,
    actorId: string,
    meta: RequestMetadata,
  ): Promise<PartyDto> {
    const saved = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.party.findUnique({ where: { id } });
      if (!existing) {
        throw new NotFoundException({
          code: 'PARTY_NOT_FOUND',
          message: 'Party not found.',
        });
      }

      const updated = await tx.party.update({
        where: { id },
        data: {
          isActive,
          version: { increment: 1 },
        },
      });

      await this.auditService.record(tx, {
        actorId,
        actorType: 'OWNER',
        action: isActive ? 'PARTY_RESTORED' : 'PARTY_ARCHIVED',
        entityType: 'Party',
        entityId: updated.id,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
      });

      return updated;
    });

    return this.toDto(saved);
  }

  private toDto(row: Party): PartyDto {
    return {
      id: row.id,
      partyType: row.partyType,
      name: row.name,
      phone: row.phone,
      email: row.email,
      gstin: row.gstin,
      billingAddress: row.billingAddress,
      shippingAddress: row.shippingAddress,
      state: row.state,
      notes: row.notes,
      isActive: row.isActive,
      version: row.version,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }
}
