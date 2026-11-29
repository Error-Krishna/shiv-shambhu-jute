import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { InvoiceTotalsPreviewDto, PaginatedResponse, SaleDto } from '@jute/contracts';
import {
  Prisma,
  type Party,
  type Payment,
  type PaymentAllocation,
  type Sale,
  type SaleLine,
} from '@prisma/client';
import Decimal from 'decimal.js';
import { IdempotencyService } from '../../common/finance/idempotency.service';
import { resolveAndCalculateInvoice } from '../../common/finance/invoice-calc.helper';
import { computeIndianFinancialYear } from '../../common/finance/money';
import {
  deriveInvoicePaymentSummary,
  formatDateOnly,
  parseDateOnly,
} from '../../common/finance/payment-status';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import type { RequestMetadata } from '../auth/auth.service';
import { PartiesService } from '../parties/parties.service';
import { SettingsService } from '../settings/settings.service';
import type {
  CreateSaleDto,
  ListSalesQueryDto,
  PreviewSaleDto,
  UpdateSaleDto,
} from './dto/sales.dto';
import { InvoicePdfService } from './invoice-pdf.service';

type SaleWithRelations = Sale & {
  customer: Party;
  lines: SaleLine[];
  allocations: Array<PaymentAllocation & { payment: Payment }>;
};

@Injectable()
export class SalesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly idempotency: IdempotencyService,
    private readonly settingsService: SettingsService,
    private readonly partiesService: PartiesService,
    private readonly pdfService: InvoicePdfService,
  ) {}

  async preview(dto: PreviewSaleDto): Promise<InvoiceTotalsPreviewDto> {
    return resolveAndCalculateInvoice(this.prisma, dto);
  }

  async createDraft(dto: CreateSaleDto, actorId: string, meta: RequestMetadata): Promise<SaleDto> {
    await this.assertValidCustomer(this.prisma, dto.customerId);
    const entryMode = dto.entryMode ?? 'APP_ENTRY';
    if (entryMode === 'EXTERNAL_RECORD' && !dto.externalReference?.trim()) {
      throw new BadRequestException({
        code: 'EXTERNAL_REFERENCE_REQUIRED',
        message: 'External invoice reference is required when recording an external sale.',
      });
    }

    const calc = await resolveAndCalculateInvoice(this.prisma, dto);

    const created = await this.prisma.$transaction(async (tx) => {
      const row = await tx.sale.create({
        data: {
          customerId: dto.customerId,
          entryMode,
          externalReference: dto.externalReference?.trim() || null,
          invoiceNumber: null,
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
          customer: true,
          lines: { orderBy: { lineOrder: 'asc' } },
          allocations: { include: { payment: true } },
        },
      });

      await this.auditService.record(tx, {
        actorId,
        actorType: 'OWNER',
        action: 'SALE_DRAFT_CREATED',
        entityType: 'Sale',
        entityId: row.id,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
        metadata: { totalAmount: calc.totalAmount, entryMode },
      });

      return row;
    });

    return this.toDto(created);
  }

  async updateDraft(
    id: string,
    dto: UpdateSaleDto,
    actorId: string,
    meta: RequestMetadata,
  ): Promise<SaleDto> {
    const updated = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.sale.findUnique({
        where: { id },
        include: { lines: { orderBy: { lineOrder: 'asc' } } },
      });
      if (!existing) {
        throw new NotFoundException({ code: 'SALE_NOT_FOUND', message: 'Sale not found.' });
      }
      if (existing.status !== 'DRAFT') {
        throw new ConflictException({
          code: 'IMMUTABLE_POSTED_DOCUMENT',
          message: 'Only DRAFT sales can be edited.',
        });
      }
      if (dto.expectedVersion !== undefined && dto.expectedVersion !== existing.version) {
        throw new ConflictException({
          code: 'VERSION_CONFLICT',
          message: 'Sale draft was modified concurrently. Refresh and retry.',
        });
      }

      if (dto.customerId) {
        await this.assertValidCustomer(tx, dto.customerId);
      }

      const nextLines = dto.lines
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
        lines: nextLines,
      });

      await tx.saleLine.deleteMany({ where: { saleId: id } });

      const saved = await tx.sale.update({
        where: { id },
        data: {
          customerId: dto.customerId ?? existing.customerId,
          ...(dto.externalReference !== undefined
            ? { externalReference: dto.externalReference?.trim() || null }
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
          customer: true,
          lines: { orderBy: { lineOrder: 'asc' } },
          allocations: { include: { payment: true } },
        },
      });

      await this.auditService.record(tx, {
        actorId,
        actorType: 'OWNER',
        action: 'SALE_DRAFT_UPDATED',
        entityType: 'Sale',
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
      const existing = await tx.sale.findUnique({ where: { id } });
      if (!existing) {
        throw new NotFoundException({ code: 'SALE_NOT_FOUND', message: 'Sale not found.' });
      }
      if (existing.status !== 'DRAFT') {
        throw new ConflictException({
          code: 'IMMUTABLE_POSTED_DOCUMENT',
          message: 'Posted or cancelled sales cannot be deleted.',
        });
      }

      await tx.sale.delete({ where: { id } });
      await this.auditService.record(tx, {
        actorId,
        actorType: 'OWNER',
        action: 'SALE_DRAFT_DELETED',
        entityType: 'Sale',
        entityId: id,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
      });
    });
  }

  async post(
    id: string,
    actorId: string,
    idempotencyKey: string | undefined,
    meta: RequestMetadata,
  ): Promise<SaleDto> {
    return this.idempotency.execute(idempotencyKey, `SALE_POST:${id}`, { id }, 200, async (tx) => {
      await tx.$queryRaw`SELECT id FROM "sales" WHERE id = ${id}::uuid FOR UPDATE`;

      const existing = await tx.sale.findUnique({
        where: { id },
        include: {
          customer: true,
          lines: { orderBy: { lineOrder: 'asc' } },
          allocations: { include: { payment: true } },
        },
      });
      if (!existing) {
        throw new NotFoundException({ code: 'SALE_NOT_FOUND', message: 'Sale not found.' });
      }
      if (existing.status !== 'DRAFT') {
        throw new ConflictException({
          code: 'INVALID_STATUS_TRANSITION',
          message: `Sale is already ${existing.status}.`,
        });
      }

      const settings = await tx.businessSettings.upsert({
        where: { singletonKey: 'DEFAULT' },
        update: {},
        create: { singletonKey: 'DEFAULT' },
      });

      if (existing.supplyType !== 'NO_GST' && !settings.registeredState) {
        throw new BadRequestException({
          code: 'TAX_CONFIGURATION_INCOMPLETE',
          message:
            'Configure Business Registered State in Settings before posting GST sales invoices.',
        });
      }

      let assignedInvoiceNumber: string;
      if (existing.entryMode === 'EXTERNAL_RECORD') {
        if (!existing.externalReference) {
          throw new BadRequestException({
            code: 'EXTERNAL_REFERENCE_REQUIRED',
            message: 'External invoice reference is required.',
          });
        }
        const dup = await tx.sale.findUnique({
          where: { invoiceNumber: existing.externalReference },
        });
        if (dup) {
          throw new ConflictException({
            code: 'DUPLICATE_INVOICE_NUMBER',
            message: `Invoice number '${existing.externalReference}' already exists.`,
          });
        }
        assignedInvoiceNumber = existing.externalReference;
      } else {
        const fy = computeIndianFinancialYear(
          existing.invoiceDate,
          settings.financialYearStartMonth,
        );
        const seqRows = await tx.$queryRaw<Array<{ last_number: number }>>`
            INSERT INTO "invoice_sequences" ("id", "series_key", "financial_year", "last_number", "updated_at")
            VALUES (gen_random_uuid(), 'SALE', ${fy}, 1, NOW())
            ON CONFLICT ("series_key", "financial_year")
            DO UPDATE SET "last_number" = "invoice_sequences"."last_number" + 1, "updated_at" = NOW()
            RETURNING "last_number"
          `;
        const seqNum = seqRows[0]?.last_number ?? 1;
        assignedInvoiceNumber = `${settings.invoicePrefix}/${fy}/${String(seqNum).padStart(4, '0')}`;
      }

      const saved = await tx.sale.update({
        where: { id },
        data: {
          status: 'POSTED',
          invoiceNumber: assignedInvoiceNumber,
          postedAt: new Date(),
          version: { increment: 1 },
        },
        include: {
          customer: true,
          lines: { orderBy: { lineOrder: 'asc' } },
          allocations: { include: { payment: true } },
        },
      });

      await this.auditService.record(tx, {
        actorId,
        actorType: 'OWNER',
        action: 'SALE_POSTED',
        entityType: 'Sale',
        entityId: saved.id,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
        metadata: {
          invoiceNumber: saved.invoiceNumber,
          totalAmount: saved.totalAmount.toFixed(2),
        },
      });

      return this.toDto(saved);
    });
  }

  async cancel(
    id: string,
    reason: string,
    actorId: string,
    meta: RequestMetadata,
  ): Promise<SaleDto> {
    const saved = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.sale.findUnique({
        where: { id },
        include: { allocations: { where: { status: 'ACTIVE' } } },
      });
      if (!existing) {
        throw new NotFoundException({ code: 'SALE_NOT_FOUND', message: 'Sale not found.' });
      }
      if (existing.status !== 'POSTED') {
        throw new ConflictException({
          code: 'INVALID_STATUS_TRANSITION',
          message: 'Only POSTED sales can be cancelled.',
        });
      }
      if (existing.allocations.length > 0) {
        throw new ConflictException({
          code: 'ACTIVE_ALLOCATIONS_EXIST',
          message: 'Reverse active receipt allocations before cancelling this sale.',
        });
      }

      const updated = await tx.sale.update({
        where: { id },
        data: {
          status: 'CANCELLED',
          cancelledAt: new Date(),
          cancellationReason: reason.trim(),
          version: { increment: 1 },
        },
        include: {
          customer: true,
          lines: { orderBy: { lineOrder: 'asc' } },
          allocations: { include: { payment: true } },
        },
      });

      await this.auditService.record(tx, {
        actorId,
        actorType: 'OWNER',
        action: 'SALE_CANCELLED',
        entityType: 'Sale',
        entityId: updated.id,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
        reason: reason.trim(),
        metadata: { preservedInvoiceNumber: updated.invoiceNumber },
      });

      return updated;
    });

    return this.toDto(saved);
  }

  async generatePdf(id: string): Promise<{ filename: string; buffer: Buffer }> {
    const sale = await this.getById(id);
    if (sale.status === 'DRAFT') {
      throw new ConflictException({
        code: 'CANNOT_PDF_DRAFT',
        message: 'Post the sale invoice to assign an invoice number before generating PDF.',
      });
    }
    const [customer, settings] = await Promise.all([
      this.partiesService.getById(sale.customerId),
      this.settingsService.getOrCreateBusinessSettings(),
    ]);

    const buffer = await this.pdfService.generateSaleInvoicePdf(sale, customer, settings);
    const safeNumber = (sale.invoiceNumber ?? sale.id).replace(/[^a-zA-Z0-9_-]/g, '_');
    return { filename: `invoice-${safeNumber}.pdf`, buffer };
  }

  async getById(id: string): Promise<SaleDto> {
    const row = await this.prisma.sale.findUnique({
      where: { id },
      include: {
        customer: true,
        lines: { orderBy: { lineOrder: 'asc' } },
        allocations: { include: { payment: true } },
      },
    });
    if (!row) {
      throw new NotFoundException({ code: 'SALE_NOT_FOUND', message: 'Sale not found.' });
    }
    return this.toDto(row);
  }

  async list(query: ListSalesQueryDto): Promise<PaginatedResponse<SaleDto>> {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 25;

    const where: Prisma.SaleWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.customerId ? { customerId: query.customerId } : {}),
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
              { invoiceNumber: { contains: query.search.trim(), mode: 'insensitive' } },
              { externalReference: { contains: query.search.trim(), mode: 'insensitive' } },
              { customer: { name: { contains: query.search.trim(), mode: 'insensitive' } } },
            ],
          }
        : {}),
    };

    const rows = await this.prisma.sale.findMany({
      where,
      include: {
        customer: true,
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

  private async assertValidCustomer(
    db: PrismaService | Prisma.TransactionClient,
    customerId: string,
  ): Promise<void> {
    const party = await db.party.findUnique({ where: { id: customerId } });
    if (!party || !party.isActive) {
      throw new BadRequestException({
        code: 'INVALID_CUSTOMER',
        message: 'Customer party does not exist or is archived.',
      });
    }
    if (party.partyType === 'SUPPLIER') {
      throw new BadRequestException({
        code: 'INVALID_CUSTOMER_ROLE',
        message: 'Selected party is a Supplier only, not a Customer.',
      });
    }
  }

  private toDto(row: SaleWithRelations): SaleDto {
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
      customerId: row.customerId,
      customerName: row.customer.name,
      entryMode: row.entryMode,
      invoiceNumber: row.invoiceNumber,
      externalReference: row.externalReference,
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
      settledReceivedAmount: summary.settledAmount,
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
