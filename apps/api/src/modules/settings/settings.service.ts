import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { BusinessSettingsDto, TaxRateDto } from '@jute/contracts';
import { Prisma, type BusinessSettings, type TaxRate } from '@prisma/client';
import { toDecimal } from '../../common/finance/money';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import type { RequestMetadata } from '../auth/auth.service';
import { normalizeHsnSac } from '../catalog/catalog-validation';
import { normalizeGstin } from '../parties/party-normalization';
import type {
  CreateTaxRateDto,
  UpdateBusinessSettingsDto,
  UpdateTaxRateDto,
} from './dto/settings.dto';

const SAFE_LOGO_DATA_URL_REGEX = /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/;

@Injectable()
export class SettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async getOrCreateBusinessSettings(): Promise<BusinessSettingsDto> {
    const row = await this.prisma.businessSettings.upsert({
      where: { singletonKey: 'DEFAULT' },
      update: {},
      create: { singletonKey: 'DEFAULT' },
    });
    return this.toSettingsDto(row);
  }

  async updateBusinessSettings(
    dto: UpdateBusinessSettingsDto,
    actorId: string,
    meta: RequestMetadata,
  ): Promise<BusinessSettingsDto> {
    const gstin =
      dto.gstin !== undefined ? (dto.gstin?.trim() ? normalizeGstin(dto.gstin) : null) : undefined;

    if (dto.logoDataUrl !== undefined && dto.logoDataUrl !== null && dto.logoDataUrl.trim()) {
      if (!SAFE_LOGO_DATA_URL_REGEX.test(dto.logoDataUrl.trim())) {
        throw new BadRequestException({
          code: 'INVALID_LOGO_FORMAT',
          message: 'Logo must be a valid base64 PNG, JPEG, or WebP data URL.',
        });
      }
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.businessSettings.upsert({
        where: { singletonKey: 'DEFAULT' },
        update: {},
        create: { singletonKey: 'DEFAULT' },
      });

      const saved = await tx.businessSettings.update({
        where: { singletonKey: 'DEFAULT' },
        data: {
          ...(dto.legalName !== undefined ? { legalName: dto.legalName?.trim() || null } : {}),
          ...(dto.tradeName !== undefined ? { tradeName: dto.tradeName?.trim() || null } : {}),
          ...(gstin !== undefined ? { gstin } : {}),
          ...(dto.registeredState !== undefined
            ? { registeredState: dto.registeredState?.trim() || null }
            : {}),
          ...(dto.address !== undefined ? { address: dto.address?.trim() || null } : {}),
          ...(dto.phone !== undefined ? { phone: dto.phone?.trim() || null } : {}),
          ...(dto.email !== undefined ? { email: dto.email?.trim().toLowerCase() || null } : {}),
          ...(dto.logoDataUrl !== undefined
            ? { logoDataUrl: dto.logoDataUrl?.trim() || null }
            : {}),
          ...(dto.invoicePrefix !== undefined
            ? { invoicePrefix: dto.invoicePrefix.trim().toUpperCase() }
            : {}),
          ...(dto.financialYearStartMonth !== undefined
            ? { financialYearStartMonth: dto.financialYearStartMonth }
            : {}),
          ...(dto.invoiceTerms !== undefined
            ? { invoiceTerms: dto.invoiceTerms?.trim() || null }
            : {}),
          ...(dto.bankDetailsText !== undefined
            ? { bankDetailsText: dto.bankDetailsText?.trim() || null }
            : {}),
          ...(dto.defaultPricingMode !== undefined
            ? { defaultPricingMode: dto.defaultPricingMode }
            : {}),
          ...(dto.gstConfigApproved !== undefined
            ? { gstConfigApproved: dto.gstConfigApproved }
            : {}),
        },
      });

      await this.auditService.record(tx, {
        actorId,
        actorType: 'OWNER',
        action: 'BUSINESS_SETTINGS_UPDATED',
        entityType: 'BusinessSettings',
        entityId: saved.id,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
        metadata: {
          before: {
            gstin: existing.gstin,
            registeredState: existing.registeredState,
            invoicePrefix: existing.invoicePrefix,
            defaultPricingMode: existing.defaultPricingMode,
            gstConfigApproved: existing.gstConfigApproved,
          },
          after: {
            gstin: saved.gstin,
            registeredState: saved.registeredState,
            invoicePrefix: saved.invoicePrefix,
            defaultPricingMode: saved.defaultPricingMode,
            gstConfigApproved: saved.gstConfigApproved,
          },
        },
      });

      return saved;
    });

    return this.toSettingsDto(updated);
  }

  async listTaxRates(includeInactive = false): Promise<TaxRateDto[]> {
    const rows = await this.prisma.taxRate.findMany({
      where: includeInactive ? {} : { isActive: true },
      orderBy: [{ ratePercent: 'asc' }, { name: 'asc' }],
    });
    return rows.map((row) => this.toTaxRateDto(row));
  }

  async createTaxRate(
    dto: CreateTaxRateDto,
    actorId: string,
    meta: RequestMetadata,
  ): Promise<TaxRateDto> {
    const rate = toDecimal(dto.ratePercent, 'ratePercent').toDecimalPlaces(2);
    if (rate.gt(100)) {
      throw new BadRequestException({
        code: 'INVALID_TAX_RATE',
        message: 'Tax rate cannot exceed 100%.',
      });
    }

    const name = dto.name.trim();
    const hsnSacCode = dto.hsnSacCode?.trim() ? normalizeHsnSac(dto.hsnSacCode) : null;

    const existing = await this.prisma.taxRate.findFirst({
      where: {
        name,
        ratePercent: new Prisma.Decimal(rate.toFixed(2)),
      },
    });
    if (existing) {
      throw new ConflictException({
        code: 'TAX_RATE_EXISTS',
        message: 'A tax rate with the same name and percentage already exists.',
      });
    }

    const created = await this.prisma.$transaction(async (tx) => {
      const row = await tx.taxRate.create({
        data: {
          name,
          hsnSacCode,
          ratePercent: new Prisma.Decimal(rate.toFixed(2)),
          isApprovedByAccountant: dto.isApprovedByAccountant ?? false,
        },
      });

      await this.auditService.record(tx, {
        actorId,
        actorType: 'OWNER',
        action: 'TAX_RATE_CREATED',
        entityType: 'TaxRate',
        entityId: row.id,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
        metadata: {
          name: row.name,
          ratePercent: row.ratePercent.toFixed(2),
          isApprovedByAccountant: row.isApprovedByAccountant,
        },
      });

      return row;
    });

    return this.toTaxRateDto(created);
  }

  async updateTaxRate(
    id: string,
    dto: UpdateTaxRateDto,
    actorId: string,
    meta: RequestMetadata,
  ): Promise<TaxRateDto> {
    const updated = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.taxRate.findUnique({ where: { id } });
      if (!existing) {
        throw new NotFoundException({
          code: 'TAX_RATE_NOT_FOUND',
          message: 'Tax rate not found.',
        });
      }

      const nextRate =
        dto.ratePercent !== undefined
          ? (() => {
              const r = toDecimal(dto.ratePercent, 'ratePercent').toDecimalPlaces(2);
              if (r.gt(100)) {
                throw new BadRequestException({
                  code: 'INVALID_TAX_RATE',
                  message: 'Tax rate cannot exceed 100%.',
                });
              }
              return new Prisma.Decimal(r.toFixed(2));
            })()
          : existing.ratePercent;

      const nextHsn =
        dto.hsnSacCode !== undefined
          ? dto.hsnSacCode?.trim()
            ? normalizeHsnSac(dto.hsnSacCode)
            : null
          : existing.hsnSacCode;

      const saved = await tx.taxRate.update({
        where: { id },
        data: {
          ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
          hsnSacCode: nextHsn,
          ratePercent: nextRate,
          ...(dto.isApprovedByAccountant !== undefined
            ? { isApprovedByAccountant: dto.isApprovedByAccountant }
            : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        },
      });

      await this.auditService.record(tx, {
        actorId,
        actorType: 'OWNER',
        action: 'TAX_RATE_UPDATED',
        entityType: 'TaxRate',
        entityId: saved.id,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
        metadata: {
          before: {
            ratePercent: existing.ratePercent.toFixed(2),
            isApprovedByAccountant: existing.isApprovedByAccountant,
            isActive: existing.isActive,
          },
          after: {
            ratePercent: saved.ratePercent.toFixed(2),
            isApprovedByAccountant: saved.isApprovedByAccountant,
            isActive: saved.isActive,
          },
        },
      });

      return saved;
    });

    return this.toTaxRateDto(updated);
  }

  private toSettingsDto(row: BusinessSettings): BusinessSettingsDto {
    return {
      id: row.id,
      legalName: row.legalName,
      tradeName: row.tradeName,
      gstin: row.gstin,
      registeredState: row.registeredState,
      address: row.address,
      phone: row.phone,
      email: row.email,
      logoDataUrl: row.logoDataUrl,
      invoicePrefix: row.invoicePrefix,
      financialYearStartMonth: row.financialYearStartMonth,
      invoiceTerms: row.invoiceTerms,
      bankDetailsText: row.bankDetailsText,
      defaultPricingMode: row.defaultPricingMode,
      gstConfigApproved: row.gstConfigApproved,
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private toTaxRateDto(row: TaxRate): TaxRateDto {
    return {
      id: row.id,
      name: row.name,
      hsnSacCode: row.hsnSacCode,
      ratePercent: row.ratePercent.toFixed(2),
      isApprovedByAccountant: row.isApprovedByAccountant,
      isActive: row.isActive,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }
}
