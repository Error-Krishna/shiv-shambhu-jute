import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { InvoiceTotalsPreviewDto, PaginatedResponse, PurchaseDto } from '@jute/contracts';
import {
  Prisma,
  type Party,
  type Payment,
  type PaymentAllocation,
  type Purchase,
  type PurchaseLine,
} from '@prisma/client';
import Decimal from 'decimal.js';
import { IdempotencyService } from '../../common/finance/idempotency.service';
import { resolveAndCalculateInvoice } from '../../common/finance/invoice-calc.helper';
import {
  deriveInvoicePaymentSummary,
  formatDateOnly,
  parseDateOnly,
} from '../../common/finance/payment-status';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import type { RequestMetadata } from '../auth/auth.service';
import type {
  CreatePurchaseDto,
  ListPurchasesQueryDto,
  PreviewPurchaseDto,
  UpdatePurchaseDto,
} from './dto/purchases.dto';

type PurchaseWithRelations = Purchase & {
  supplier: Party;
  lines: PurchaseLine[];
  allocations: Array<PaymentAllocation & { payment: Payment }>;
};

@Injectable()
export class PurchasesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly idempotency: IdempotencyService,
  ) {}

  async preview(dto: PreviewPurchaseDto): Promise<InvoiceTotalsPreviewDto> {
    return resolveAndCalculateInvoice(this.prisma, dto);
  }

  async createDraft(
    dto: CreatePurchaseDto,
    actorId: string,
    meta: RequestMetadata,
  ): Promise<PurchaseDto> {
    await this.assertValidSupplier(this.prisma, dto.supplierId);
    const calc = await resolveAndCalculateInvoice(this.prisma, dto);
    const supplierInvoiceNo = dto.supplierInvoiceNo.trim();

    const duplicateRef = await this.prisma.purchase.findFirst({
      where: {
        supplierId: dto.supplierId,
        supplierInvoiceNo,
        status: { not: 'CANCELLED' },
      },
    });
    if (duplicateRef) {
      throw new ConflictException({
        code: 'DUPLICATE_SUPPLIER_INVOICE',
        message: `Supplier invoice '${supplierInvoiceNo}' already exists for this supplier.`,
      });
    }

    const created = await this.prisma.$transaction(async (tx) => {
      const row = await tx.purchase.create({
        data: {
          supplierId: dto.supplierId,
          entryMode: dto.entryMode ?? 'APP_ENTRY',
          supplierInvoiceNo,
          invoiceDate: parseDateOnly(dto.invoiceDate),
          dueDate: dto.dueDate ? parseDateOnly(dto.dueDate) : null,
          pricingMode: calc.pricingMode,
          supplyType: calc.supplyType,
          status: 'DRAFT',
          taxableSubtotal: new Prisma.Decimal(calc.taxableSubtotal),
          cgstTotal: new Prisma.Decimal(calc.cgstTotal),
          sgstTotal: new Prisma.Decimal(calc.sgstTotal),
          igstTotal: new Prisma.Decimal(calc.igstTotal),
          freightCharges: new Prisma.Decimal(calc.freightCharges),
          otherCharges: new Prisma.Decimal(calc.otherCharges),
          roundOff: new Prisma.Decimal(calc.roundOff),
          totalAmount: new Prisma.Decimal(calc.totalAmount),
          notes: dto.notes?.trim() || null,
          lines: {
            create: calc.lines.map((line) => ({
              lineOrder: line.lineOrder,
              catalogItemId: line.catalogItemId,
              description: line.description,
              hsnSacCode: line.hsnSacCode,
              unitCode: line.unitCode,
              quantity: new Prisma.Decimal(line.quantity),
              unitRate: new Prisma.Decimal(line.unitRate),
              discountAmount: new Prisma.Decimal(line.discountAmount),
              taxRateId: line.taxRateId,
              taxRatePercent: new Prisma.Decimal(line.taxRatePercent),
              taxableValue: new Prisma.Decimal(line.taxableValue),
              cgstAmount: new Prisma.Decimal(line.cgstAmount),
              sgstAmount: new Prisma.Decimal(line.sgstAmount),
              igstAmount: new Prisma.Decimal(line.igstAmount),
              lineTotal: new Prisma.Decimal(line.lineTotal),
            })),
          },
        },
        include: {
          supplier: true,
          lines: { orderBy: { lineOrder: 'asc' } },
          allocations: { include: { payment: true } },
        },
      });

      await this.auditService.record(tx, {
        actorId,
        actorType: 'OWNER',
        action: 'PURCHASE_DRAFT_CREATED',
        entityType: 'Purchase',
        entityId: row.id,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
        metadata: { supplierInvoiceNo: row.supplierInvoiceNo, totalAmount: calc.totalAmount },
      });

      return row;
    });

    return this.toDto(created);
  }

  async updateDraft(
    id: string,
    dto: UpdatePurchaseDto,
    actorId: string,
    meta: RequestMetadata,
  ): Promise<PurchaseDto> {
    const updated = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.purchase.findUnique({
        where: { id },
        include: { lines: { orderBy: { lineOrder: 'asc' } } },
      });
      if (!existing) {
        throw new NotFoundException({
          code: 'PURCHASE_NOT_FOUND',
          message: 'Purchase not found.',
        });
      }
      if (existing.status !== 'DRAFT') {
        throw new ConflictException({
          code: 'IMMUTABLE_POSTED_DOCUMENT',
          message: 'Only DRAFT purchases can be edited. Posted records require cancellation.',
        });
      }
      if (dto.expectedVersion !== undefined && dto.expectedVersion !== existing.version) {
        throw new ConflictException({
          code: 'VERSION_CONFLICT',
          message: 'Purchase draft was modified concurrently. Refresh and retry.',
        });
      }

      const nextSupplierId = dto.supplierId ?? existing.supplierId;
      if (dto.supplierId) {
        await this.assertValidSupplier(tx, dto.supplierId);
      }

      const nextLineInputs = dto.lines
        ? dto.lines
        : existing.lines.map((l) => ({
            catalogItemId: l.catalogItemId ?? undefined,
            description: l.description,
            hsnSacCode: l.hsnSacCode ?? undefined,
            unitCode: l.unitCode,
            quantity: l.quantity.toFixed(4),
            unitRate: l.unitRate.toFixed(2),
            discountAmount: l.discountAmount.toFixed(2),
            taxRateId: l.taxRateId ?? undefined,
            taxRatePercent: l.taxRatePercent.toFixed(2),
          }));

      const calc = await resolveAndCalculateInvoice(tx, {
        pricingMode: dto.pricingMode ?? existing.pricingMode,
        supplyType: dto.supplyType ?? existing.supplyType,
        freightCharges: dto.freightCharges ?? existing.freightCharges.toFixed(2),
        otherCharges: dto.otherCharges ?? existing.otherCharges.toFixed(2),
        roundOff: dto.roundOff ?? existing.roundOff.toFixed(2),
        lines: nextLineInputs,
      });

      await tx.purchaseLine.deleteMany({ where: { purchaseId: id } });

      const saved = await tx.purchase.update({
        where: { id },
        data: {
          supplierId: nextSupplierId,
          ...(dto.supplierInvoiceNo !== undefined
            ? { supplierInvoiceNo: dto.supplierInvoiceNo.trim() }
            : {}),
          ...(dto.invoiceDate !== undefined ? { invoiceDate: parseDateOnly(dto.invoiceDate) } : {}),
          ...(dto.dueDate !== undefined
            ? { dueDate: dto.dueDate ? parseDateOnly(dto.dueDate) : null }
            : {}),
          pricingMode: calc.pricingMode,
          supplyType: calc.supplyType,
          taxableSubtotal: new Prisma.Decimal(calc.taxableSubtotal),
          cgstTotal: new Prisma.Decimal(calc.cgstTotal),
          sgstTotal: new Prisma.Decimal(calc.sgstTotal),
          igstTotal: new Prisma.Decimal(calc.igstTotal),
          freightCharges: new Prisma.Decimal(calc.freightCharges),
          otherCharges: new Prisma.Decimal(calc.otherCharges),
          roundOff: new Prisma.Decimal(calc.roundOff),
          totalAmount: new Prisma.Decimal(calc.totalAmount),
          ...(dto.notes !== undefined ? { notes: dto.notes?.trim() || null } : {}),
          version: { increment: 1 },
          lines: {
            create: calc.lines.map((line) => ({
              lineOrder: line.lineOrder,
              catalogItemId: line.catalogItemId,
              description: line.description,
              hsnSacCode: line.hsnSacCode,
              unitCode: line.unitCode,
              quantity: new Prisma.Decimal(line.quantity),
              unitRate: new Prisma.Decimal(line.unitRate),
              discountAmount: new Prisma.Decimal(line.discountAmount),
              taxRateId: line.taxRateId,
              taxRatePercent: new Prisma.Decimal(line.taxRatePercent),
              taxableValue: new Prisma.Decimal(line.taxableValue),
              cgstAmount: new Prisma.Decimal(line.cgstAmount),
              sgstAmount: new Prisma.Decimal(line.sgstAmount),
              igstAmount: new Prisma.Decimal(line.igstAmount),
              lineTotal: new Prisma.Decimal(line.lineTotal),
            })),
          },
        },
        include: {
          supplier: true,
          lines: { orderBy: { lineOrder: 'asc' } },
          allocations: { include: { payment: true } },
        },
      });

      await this.auditService.record(tx, {
        actorId,
        actorType: 'OWNER',
        action: 'PURCHASE_DRAFT_UPDATED',
        entityType: 'Purchase',
        entityId: saved.id,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
        metadata: { totalAmount: calc.totalAmount },
      });

      return saved;
    });

    return this.toDto(updated);
  }

  async deleteDraft(id: string, actorId: string, meta: RequestMetadata): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const existing = await tx.purchase.findUnique({ where: { id } });
      if (!existing) {
        throw new NotFoundException({
          code: 'PURCHASE_NOT_FOUND',
          message: 'Purchase not found.',
        });
      }
      if (existing.status !== 'DRAFT') {
        throw new ConflictException({
          code: 'IMMUTABLE_POSTED_DOCUMENT',
          message: 'Posted or cancelled purchases cannot be deleted.',
        });
      }

      await tx.purchase.delete({ where: { id } });
      await this.auditService.record(tx, {
        actorId,
        actorType: 'OWNER',
        action: 'PURCHASE_DRAFT_DELETED',
        entityType: 'Purchase',
        entityId: id,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
        metadata: { supplierInvoiceNo: existing.supplierInvoiceNo },
      });
    });
  }

  async post(
    id: string,
    actorId: string,
    idempotencyKey: string | undefined,
    meta: RequestMetadata,
  ): Promise<PurchaseDto> {
    return this.idempotency.execute(
      idempotencyKey,
      `PURCHASE_POST:${id}`,
      { id },
      200,
      async (tx) => {
        const existing = await tx.purchase.findUnique({
          where: { id },
          include: {
            supplier: true,
            lines: { orderBy: { lineOrder: 'asc' } },
            allocations: { include: { payment: true } },
          },
        });
        if (!existing) {
          throw new NotFoundException({
            code: 'PURCHASE_NOT_FOUND',
            message: 'Purchase not found.',
          });
        }
        if (existing.status !== 'DRAFT') {
          throw new ConflictException({
            code: 'INVALID_STATUS_TRANSITION',
            message: `Purchase is already ${existing.status}.`,
          });
        }

        if (existing.supplyType !== 'NO_GST') {
          const settings = await tx.businessSettings.findUnique({
            where: { singletonKey: 'DEFAULT' },
          });
          if (!settings?.registeredState) {
            throw new BadRequestException({
              code: 'TAX_CONFIGURATION_INCOMPLETE',
              message:
                'Configure Business Registered State in Settings before posting GST purchases.',
            });
          }
        }

        const saved = await tx.purchase.update({
          where: { id },
          data: {
            status: 'POSTED',
            postedAt: new Date(),
            version: { increment: 1 },
          },
          include: {
            supplier: true,
            lines: { orderBy: { lineOrder: 'asc' } },
            allocations: { include: { payment: true } },
          },
        });

        await this.auditService.record(tx, {
          actorId,
          actorType: 'OWNER',
          action: 'PURCHASE_POSTED',
          entityType: 'Purchase',
          entityId: saved.id,
          requestId: meta.requestId,
          ipAddress: meta.ipAddress,
          metadata: {
            supplierInvoiceNo: saved.supplierInvoiceNo,
            totalAmount: saved.totalAmount.toFixed(2),
          },
        });

        return this.toDto(saved);
      },
    );
  }

  async cancel(
    id: string,
    reason: string,
    actorId: string,
    meta: RequestMetadata,
  ): Promise<PurchaseDto> {
    const saved = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.purchase.findUnique({
        where: { id },
        include: {
          allocations: { where: { status: 'ACTIVE' } },
        },
      });
      if (!existing) {
        throw new NotFoundException({
          code: 'PURCHASE_NOT_FOUND',
          message: 'Purchase not found.',
        });
      }
      if (existing.status !== 'POSTED') {
        throw new ConflictException({
          code: 'INVALID_STATUS_TRANSITION',
          message: 'Only POSTED purchases can be cancelled.',
        });
      }
      if (existing.allocations.length > 0) {
        throw new ConflictException({
          code: 'ACTIVE_ALLOCATIONS_EXIST',
          message: 'Reverse or release active payment allocations before cancelling this purchase.',
        });
      }

      const updated = await tx.purchase.update({
        where: { id },
        data: {
          status: 'CANCELLED',
          cancelledAt: new Date(),
          cancellationReason: reason.trim(),
          version: { increment: 1 },
        },
        include: {
          supplier: true,
          lines: { orderBy: { lineOrder: 'asc' } },
          allocations: { include: { payment: true } },
        },
      });

      await this.auditService.record(tx, {
        actorId,
        actorType: 'OWNER',
        action: 'PURCHASE_CANCELLED',
        entityType: 'Purchase',
        entityId: updated.id,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
        reason: reason.trim(),
      });

      return updated;
    });

    return this.toDto(saved);
  }

  async getById(id: string): Promise<PurchaseDto> {
    const row = await this.prisma.purchase.findUnique({
      where: { id },
      include: {
        supplier: true,
        lines: { orderBy: { lineOrder: 'asc' } },
        allocations: { include: { payment: true } },
      },
    });
    if (!row) {
      throw new NotFoundException({
        code: 'PURCHASE_NOT_FOUND',
        message: 'Purchase not found.',
      });
    }
    return this.toDto(row);
  }

  async list(query: ListPurchasesQueryDto): Promise<PaginatedResponse<PurchaseDto>> {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 25;

    const where: Prisma.PurchaseWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.supplierId ? { supplierId: query.supplierId } : {}),
      ...(query.fromDate || query.toDate
        ? {
            invoiceDate: {
              ...(query.fromDate ? { gte: parseDateOnly(query.fromDate) } : {}),
              ...(query.toDate ? { lte: parseDateOnly(query.toDate) } : {}),
            },
          }
        : {}),
      ...(query.search?.trim()
        ? {
            OR: [
              { supplierInvoiceNo: { contains: query.search.trim(), mode: 'insensitive' } },
              { supplier: { name: { contains: query.search.trim(), mode: 'insensitive' } } },
            ],
          }
        : {}),
    };

    const rows = await this.prisma.purchase.findMany({
      where,
      include: {
        supplier: true,
        lines: { orderBy: { lineOrder: 'asc' } },
        allocations: { include: { payment: true } },
      },
      orderBy: [{ invoiceDate: 'desc' }, { createdAt: 'desc' }],
    });

    const allDtos = rows.map((row) => this.toDto(row));
    const filtered = query.paymentStatus
      ? allDtos.filter((dto) => dto.derivedPaymentStatus === query.paymentStatus)
      : allDtos;

    const totalItems = filtered.length;
    const paged = filtered.slice((page - 1) * pageSize, page * pageSize);

    return {
      items: paged,
      meta: {
        page,
        pageSize,
        totalItems,
        totalPages: Math.max(1, Math.ceil(totalItems / pageSize)),
      },
    };
  }

  private async assertValidSupplier(
    db: PrismaService | Prisma.TransactionClient,
    supplierId: string,
  ): Promise<void> {
    const party = await db.party.findUnique({ where: { id: supplierId } });
    if (!party || !party.isActive) {
      throw new BadRequestException({
        code: 'INVALID_SUPPLIER',
        message: 'Supplier party does not exist or is archived.',
      });
    }
    if (party.partyType === 'CUSTOMER') {
      throw new BadRequestException({
        code: 'INVALID_SUPPLIER_ROLE',
        message: 'Selected party is a Customer only, not a Supplier.',
      });
    }
  }

  private toDto(row: PurchaseWithRelations): PurchaseDto {
    let settled = new Decimal(0);
    let pending = new Decimal(0);

    for (const alloc of row.allocations) {
      if (alloc.status !== 'ACTIVE') continue;
      if (alloc.payment.verificationStatus === 'VERIFIED') {
        settled = settled.plus(alloc.allocatedAmount.toFixed(2));
      } else if (alloc.payment.verificationStatus === 'PENDING_CLEARING') {
        pending = pending.plus(alloc.allocatedAmount.toFixed(2));
      }
    }

    const summary = deriveInvoicePaymentSummary({
      status: row.status,
      totalAmount: row.totalAmount.toFixed(2),
      settledAmount: settled.toFixed(2),
      pendingClearingAmount: pending.toFixed(2),
      dueDate: row.dueDate ? formatDateOnly(row.dueDate) : null,
    });

    return {
      id: row.id,
      supplierId: row.supplierId,
      supplierName: row.supplier.name,
      entryMode: row.entryMode,
      supplierInvoiceNo: row.supplierInvoiceNo,
      invoiceDate: formatDateOnly(row.invoiceDate),
      dueDate: row.dueDate ? formatDateOnly(row.dueDate) : null,
      pricingMode: row.pricingMode,
      supplyType: row.supplyType,
      status: row.status,
      taxableSubtotal: row.taxableSubtotal.toFixed(2),
      cgstTotal: row.cgstTotal.toFixed(2),
      sgstTotal: row.sgstTotal.toFixed(2),
      igstTotal: row.igstTotal.toFixed(2),
      freightCharges: row.freightCharges.toFixed(2),
      otherCharges: row.otherCharges.toFixed(2),
      roundOff: row.roundOff.toFixed(2),
      totalAmount: row.totalAmount.toFixed(2),
      settledPaidAmount: summary.settledAmount,
      pendingClearingAmount: summary.pendingClearingAmount,
      outstandingAmount: summary.outstandingAmount,
      derivedPaymentStatus: summary.derivedPaymentStatus,
      isOverdue: summary.isOverdue,
      notes: row.notes,
      cancellationReason: row.cancellationReason,
      postedAt: row.postedAt ? row.postedAt.toISOString() : null,
      cancelledAt: row.cancelledAt ? row.cancelledAt.toISOString() : null,
      version: row.version,
      lines: row.lines.map((l) => ({
        id: l.id,
        lineOrder: l.lineOrder,
        catalogItemId: l.catalogItemId,
        description: l.description,
        hsnSacCode: l.hsnSacCode,
        unitCode: l.unitCode,
        quantity: l.quantity.toFixed(4),
        unitRate: l.unitRate.toFixed(2),
        discountAmount: l.discountAmount.toFixed(2),
        taxRateId: l.taxRateId,
        taxRatePercent: l.taxRatePercent.toFixed(2),
        taxableValue: l.taxableValue.toFixed(2),
        cgstAmount: l.cgstAmount.toFixed(2),
        sgstAmount: l.sgstAmount.toFixed(2),
        igstAmount: l.igstAmount.toFixed(2),
        lineTotal: l.lineTotal.toFixed(2),
      })),
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }
}
