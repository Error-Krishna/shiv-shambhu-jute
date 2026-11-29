import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { CatalogItemDto, PaginatedResponse, UnitDto } from '@jute/contracts';
import { Prisma, type CatalogItem, type Unit } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import type { RequestMetadata } from '../auth/auth.service';
import {
  normalizeCatalogName,
  normalizeHsnSac,
  normalizeUnitCode,
  parseDecimalRateString,
} from './catalog-validation';
import type {
  CreateCatalogItemDto,
  CreateUnitDto,
  ListCatalogItemsQueryDto,
  UpdateCatalogItemDto,
  UpdateUnitDto,
} from './dto/catalog.dto';

type CatalogItemWithUnit = CatalogItem & { unit: Unit };

@Injectable()
export class CatalogService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async listUnits(includeInactive = false): Promise<UnitDto[]> {
    const rows = await this.prisma.unit.findMany({
      where: includeInactive ? {} : { isActive: true },
      orderBy: { code: 'asc' },
    });
    return rows.map((u) => this.toUnitDto(u));
  }

  async createUnit(dto: CreateUnitDto, actorId: string, meta: RequestMetadata): Promise<UnitDto> {
    const code = normalizeUnitCode(dto.code);
    const name = dto.name.trim();

    const existing = await this.prisma.unit.findUnique({ where: { code } });
    if (existing) {
      throw new ConflictException({
        code: 'UNIT_CODE_EXISTS',
        message: `Unit code '${code}' already exists.`,
      });
    }

    const created = await this.prisma.$transaction(async (tx) => {
      const unit = await tx.unit.create({
        data: { code, name },
      });

      await this.auditService.record(tx, {
        actorId,
        actorType: 'OWNER',
        action: 'UNIT_CREATED',
        entityType: 'Unit',
        entityId: unit.id,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
        metadata: { code: unit.code, name: unit.name },
      });

      return unit;
    });

    return this.toUnitDto(created);
  }

  async updateUnit(
    id: string,
    dto: UpdateUnitDto,
    actorId: string,
    meta: RequestMetadata,
  ): Promise<UnitDto> {
    const updated = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.unit.findUnique({ where: { id } });
      if (!existing) {
        throw new NotFoundException({
          code: 'UNIT_NOT_FOUND',
          message: 'Unit not found.',
        });
      }

      const saved = await tx.unit.update({
        where: { id },
        data: {
          ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        },
      });

      await this.auditService.record(tx, {
        actorId,
        actorType: 'OWNER',
        action: 'UNIT_UPDATED',
        entityType: 'Unit',
        entityId: saved.id,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
        metadata: {
          before: { name: existing.name, isActive: existing.isActive },
          after: { name: saved.name, isActive: saved.isActive },
        },
      });

      return saved;
    });

    return this.toUnitDto(updated);
  }

  async listItems(query: ListCatalogItemsQueryDto): Promise<PaginatedResponse<CatalogItemDto>> {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 25;

    const where: Prisma.CatalogItemWhereInput = {
      ...(query.includeInactive ? {} : { isActive: true }),
      ...(query.kind ? { kind: query.kind } : {}),
    };

    if (query.search?.trim()) {
      const term = query.search.trim();
      where.OR = [
        { name: { contains: term, mode: 'insensitive' } },
        { skuCode: { contains: term.toUpperCase() } },
        { hsnSacCode: { contains: term } },
      ];
    }

    const [totalItems, rows] = await Promise.all([
      this.prisma.catalogItem.count({ where }),
      this.prisma.catalogItem.findMany({
        where,
        include: { unit: true },
        orderBy: { name: 'asc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);

    return {
      items: rows.map((row) => this.toItemDto(row)),
      meta: {
        page,
        pageSize,
        totalItems,
        totalPages: Math.max(1, Math.ceil(totalItems / pageSize)),
      },
    };
  }

  async getItemById(id: string): Promise<CatalogItemDto> {
    const row = await this.prisma.catalogItem.findUnique({
      where: { id },
      include: { unit: true },
    });
    if (!row) {
      throw new NotFoundException({
        code: 'CATALOG_ITEM_NOT_FOUND',
        message: 'Catalogue item not found.',
      });
    }
    return this.toItemDto(row);
  }

  async createItem(
    dto: CreateCatalogItemDto,
    actorId: string,
    meta: RequestMetadata,
  ): Promise<CatalogItemDto> {
    const isPurchasable = dto.isPurchasable ?? true;
    const isSalable = dto.isSalable ?? true;
    if (!isPurchasable && !isSalable) {
      throw new BadRequestException({
        code: 'INVALID_CATALOG_USAGE',
        message: 'Item must be marked purchasable, salable, or both.',
      });
    }

    const unit = await this.prisma.unit.findUnique({ where: { id: dto.unitId } });
    if (!unit || !unit.isActive) {
      throw new BadRequestException({
        code: 'INVALID_UNIT',
        message: 'Selected unit does not exist or is inactive.',
      });
    }

    const name = dto.name.trim();
    const normalizedName = normalizeCatalogName(name);
    const skuCode = dto.skuCode?.trim() ? dto.skuCode.trim().toUpperCase() : null;
    const hsnSacCode = dto.hsnSacCode?.trim() ? normalizeHsnSac(dto.hsnSacCode) : null;
    const rateString = dto.referenceRate?.trim() ? parseDecimalRateString(dto.referenceRate) : null;

    if (skuCode) {
      const existingSku = await this.prisma.catalogItem.findUnique({ where: { skuCode } });
      if (existingSku) {
        throw new ConflictException({
          code: 'SKU_CODE_EXISTS',
          message: `SKU code '${skuCode}' already exists.`,
        });
      }
    }

    const created = await this.prisma.$transaction(async (tx) => {
      const item = await tx.catalogItem.create({
        data: {
          kind: dto.kind,
          name,
          normalizedName,
          skuCode,
          unitId: unit.id,
          hsnSacCode,
          referenceRate: rateString !== null ? new Prisma.Decimal(rateString) : null,
          isPurchasable,
          isSalable,
          notes: dto.notes?.trim() || null,
        },
        include: { unit: true },
      });

      await this.auditService.record(tx, {
        actorId,
        actorType: 'OWNER',
        action: 'CATALOG_ITEM_CREATED',
        entityType: 'CatalogItem',
        entityId: item.id,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
        metadata: {
          kind: item.kind,
          name: item.name,
          unitCode: item.unit.code,
          hsnSacCode: item.hsnSacCode,
        },
      });

      return item;
    });

    return this.toItemDto(created);
  }

  async updateItem(
    id: string,
    dto: UpdateCatalogItemDto,
    actorId: string,
    meta: RequestMetadata,
  ): Promise<CatalogItemDto> {
    const updated = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.catalogItem.findUnique({
        where: { id },
        include: { unit: true },
      });
      if (!existing) {
        throw new NotFoundException({
          code: 'CATALOG_ITEM_NOT_FOUND',
          message: 'Catalogue item not found.',
        });
      }

      if (dto.expectedVersion !== undefined && dto.expectedVersion !== existing.version) {
        throw new ConflictException({
          code: 'VERSION_CONFLICT',
          message: 'Catalogue item was modified by another request. Refresh and try again.',
        });
      }

      const nextPurchasable = dto.isPurchasable ?? existing.isPurchasable;
      const nextSalable = dto.isSalable ?? existing.isSalable;
      if (!nextPurchasable && !nextSalable) {
        throw new BadRequestException({
          code: 'INVALID_CATALOG_USAGE',
          message: 'Item must be marked purchasable, salable, or both.',
        });
      }

      if (dto.unitId !== undefined && dto.unitId !== existing.unitId) {
        const unit = await tx.unit.findUnique({ where: { id: dto.unitId } });
        if (!unit || !unit.isActive) {
          throw new BadRequestException({
            code: 'INVALID_UNIT',
            message: 'Selected unit does not exist or is inactive.',
          });
        }
      }

      const nextName = dto.name !== undefined ? dto.name.trim() : existing.name;
      const nextSku =
        dto.skuCode !== undefined
          ? dto.skuCode?.trim()
            ? dto.skuCode.trim().toUpperCase()
            : null
          : existing.skuCode;

      if (nextSku && nextSku !== existing.skuCode) {
        const dupSku = await tx.catalogItem.findUnique({ where: { skuCode: nextSku } });
        if (dupSku) {
          throw new ConflictException({
            code: 'SKU_CODE_EXISTS',
            message: `SKU code '${nextSku}' already exists.`,
          });
        }
      }

      const nextHsn =
        dto.hsnSacCode !== undefined
          ? dto.hsnSacCode?.trim()
            ? normalizeHsnSac(dto.hsnSacCode)
            : null
          : existing.hsnSacCode;

      const nextRate =
        dto.referenceRate !== undefined
          ? dto.referenceRate?.trim()
            ? new Prisma.Decimal(parseDecimalRateString(dto.referenceRate))
            : null
          : existing.referenceRate;

      const saved = await tx.catalogItem.update({
        where: { id },
        data: {
          ...(dto.kind !== undefined ? { kind: dto.kind } : {}),
          name: nextName,
          normalizedName: normalizeCatalogName(nextName),
          skuCode: nextSku,
          ...(dto.unitId !== undefined ? { unitId: dto.unitId } : {}),
          hsnSacCode: nextHsn,
          referenceRate: nextRate,
          isPurchasable: nextPurchasable,
          isSalable: nextSalable,
          ...(dto.notes !== undefined ? { notes: dto.notes?.trim() || null } : {}),
          version: { increment: 1 },
        },
        include: { unit: true },
      });

      await this.auditService.record(tx, {
        actorId,
        actorType: 'OWNER',
        action: 'CATALOG_ITEM_UPDATED',
        entityType: 'CatalogItem',
        entityId: saved.id,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
        metadata: {
          before: {
            name: existing.name,
            referenceRate: existing.referenceRate?.toFixed(2) ?? null,
          },
          after: {
            name: saved.name,
            referenceRate: saved.referenceRate?.toFixed(2) ?? null,
          },
        },
      });

      return saved;
    });

    return this.toItemDto(updated);
  }

  async setItemActiveState(
    id: string,
    isActive: boolean,
    actorId: string,
    meta: RequestMetadata,
  ): Promise<CatalogItemDto> {
    const saved = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.catalogItem.findUnique({ where: { id } });
      if (!existing) {
        throw new NotFoundException({
          code: 'CATALOG_ITEM_NOT_FOUND',
          message: 'Catalogue item not found.',
        });
      }

      const updated = await tx.catalogItem.update({
        where: { id },
        data: {
          isActive,
          version: { increment: 1 },
        },
        include: { unit: true },
      });

      await this.auditService.record(tx, {
        actorId,
        actorType: 'OWNER',
        action: isActive ? 'CATALOG_ITEM_RESTORED' : 'CATALOG_ITEM_ARCHIVED',
        entityType: 'CatalogItem',
        entityId: updated.id,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
      });

      return updated;
    });

    return this.toItemDto(saved);
  }

  private toUnitDto(row: Unit): UnitDto {
    return {
      id: row.id,
      code: row.code,
      name: row.name,
      isActive: row.isActive,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private toItemDto(row: CatalogItemWithUnit): CatalogItemDto {
    return {
      id: row.id,
      kind: row.kind,
      name: row.name,
      skuCode: row.skuCode,
      unitId: row.unitId,
      unit: {
        id: row.unit.id,
        code: row.unit.code,
        name: row.unit.name,
      },
      hsnSacCode: row.hsnSacCode,
      referenceRate: row.referenceRate ? row.referenceRate.toFixed(2) : null,
      isPurchasable: row.isPurchasable,
      isSalable: row.isSalable,
      notes: row.notes,
      isActive: row.isActive,
      version: row.version,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }
}
