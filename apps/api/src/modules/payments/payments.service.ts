import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { PaginatedResponse, PaymentAllocationDto, PaymentDto } from '@jute/contracts';
import {
  Prisma,
  type Party,
  type Payment,
  type PaymentAllocation,
  type Purchase,
  type Sale,
} from '@prisma/client';
import Decimal from 'decimal.js';
import { IdempotencyService } from '../../common/finance/idempotency.service';
import { roundMoney, toDecimal } from '../../common/finance/money';
import { formatDateOnly, parseDateOnly } from '../../common/finance/payment-status';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import type { RequestMetadata } from '../auth/auth.service';
import type {
  CreatePaymentDto,
  ListPaymentsQueryDto,
  PaymentAllocationInputDto,
} from './dto/payments.dto';

type PaymentWithRelations = Payment & {
  party: Party;
  allocations: Array<
    PaymentAllocation & {
      purchase: Pick<Purchase, 'id' | 'supplierInvoiceNo'> | null;
      sale: Pick<Sale, 'id' | 'invoiceNumber' | 'externalReference'> | null;
    }
  >;
};

@Injectable()
export class PaymentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly idempotency: IdempotencyService,
  ) {}

  async create(
    dto: CreatePaymentDto,
    actorId: string,
    idempotencyKey: string | undefined,
    meta: RequestMetadata,
  ): Promise<PaymentDto> {
    const amount = roundMoney(toDecimal(dto.amount, 'amount'));
    if (amount.lte(0)) {
      throw new BadRequestException({
        code: 'INVALID_PAYMENT_AMOUNT',
        message: 'Payment amount must be greater than zero.',
      });
    }

    return this.idempotency.execute(idempotencyKey, 'PAYMENT_CREATE', dto, 201, async (tx) => {
      const party = await tx.party.findUnique({ where: { id: dto.partyId } });
      if (!party || !party.isActive) {
        throw new BadRequestException({
          code: 'INVALID_PARTY',
          message: 'Selected party does not exist or is archived.',
        });
      }
      if (dto.direction === 'OUTBOUND' && party.partyType === 'CUSTOMER') {
        throw new BadRequestException({
          code: 'INVALID_PARTY_ROLE',
          message: 'Supplier payment requires a Supplier or Both-role party.',
        });
      }
      if (dto.direction === 'INBOUND' && party.partyType === 'SUPPLIER') {
        throw new BadRequestException({
          code: 'INVALID_PARTY_ROLE',
          message: 'Customer receipt requires a Customer or Both-role party.',
        });
      }

      // Cheque payments remain PENDING_CLEARING until manually cleared by the owner
      const verificationStatus = dto.mode === 'CHEQUE' ? 'PENDING_CLEARING' : 'VERIFIED';

      const created = await tx.payment.create({
        data: {
          direction: dto.direction,
          partyId: dto.partyId,
          paymentDate: parseDateOnly(dto.paymentDate),
          amount: new Prisma.Decimal(amount.toFixed(2)),
          mode: dto.mode,
          referenceNo: dto.referenceNo?.trim() || null,
          accountLabel: dto.accountLabel?.trim() || null,
          notes: dto.notes?.trim() || null,
          verificationStatus,
          clearedAt: verificationStatus === 'VERIFIED' ? new Date() : null,
        },
      });

      if (dto.allocations && dto.allocations.length > 0) {
        await this.applyAllocationsInTx(tx, created.id, dto.allocations, actorId, meta);
      }

      await this.auditService.record(tx, {
        actorId,
        actorType: 'OWNER',
        action: 'PAYMENT_RECORDED',
        entityType: 'Payment',
        entityId: created.id,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
        metadata: {
          direction: created.direction,
          mode: created.mode,
          amount: amount.toFixed(2),
          verificationStatus,
        },
      });

      return this.loadPaymentDto(tx, created.id);
    });
  }

  async allocate(
    paymentId: string,
    allocations: PaymentAllocationInputDto[],
    actorId: string,
    idempotencyKey: string | undefined,
    meta: RequestMetadata,
  ): Promise<PaymentDto> {
    return this.idempotency.execute(
      idempotencyKey,
      `PAYMENT_ALLOCATE:${paymentId}`,
      { paymentId, allocations },
      200,
      async (tx) => {
        await this.applyAllocationsInTx(tx, paymentId, allocations, actorId, meta);
        return this.loadPaymentDto(tx, paymentId);
      },
    );
  }

  async clearCheque(
    paymentId: string,
    actorId: string,
    meta: RequestMetadata,
  ): Promise<PaymentDto> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "payments" WHERE id = ${paymentId}::uuid FOR UPDATE`;
      const existing = await tx.payment.findUnique({ where: { id: paymentId } });
      if (!existing) {
        throw new NotFoundException({ code: 'PAYMENT_NOT_FOUND', message: 'Payment not found.' });
      }
      if (existing.mode !== 'CHEQUE') {
        throw new BadRequestException({
          code: 'NOT_A_CHEQUE',
          message: 'Only CHEQUE payments require clearing.',
        });
      }
      if (existing.verificationStatus !== 'PENDING_CLEARING') {
        throw new ConflictException({
          code: 'INVALID_STATUS_TRANSITION',
          message: `Cannot clear cheque with status ${existing.verificationStatus}.`,
        });
      }

      await tx.payment.update({
        where: { id: paymentId },
        data: {
          verificationStatus: 'VERIFIED',
          clearedAt: new Date(),
          version: { increment: 1 },
        },
      });

      await this.auditService.record(tx, {
        actorId,
        actorType: 'OWNER',
        action: 'CHEQUE_CLEARED',
        entityType: 'Payment',
        entityId: paymentId,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
      });

      return this.loadPaymentDto(tx, paymentId);
    });
  }

  async bounceCheque(
    paymentId: string,
    reason: string,
    actorId: string,
    meta: RequestMetadata,
  ): Promise<PaymentDto> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "payments" WHERE id = ${paymentId}::uuid FOR UPDATE`;
      const existing = await tx.payment.findUnique({ where: { id: paymentId } });
      if (!existing) {
        throw new NotFoundException({ code: 'PAYMENT_NOT_FOUND', message: 'Payment not found.' });
      }
      if (existing.mode !== 'CHEQUE') {
        throw new BadRequestException({
          code: 'NOT_A_CHEQUE',
          message: 'Only CHEQUE payments can be marked bounced.',
        });
      }
      if (existing.verificationStatus === 'BOUNCED' || existing.verificationStatus === 'REVERSED') {
        throw new ConflictException({
          code: 'INVALID_STATUS_TRANSITION',
          message: `Payment is already ${existing.verificationStatus}.`,
        });
      }

      const now = new Date();
      await tx.payment.update({
        where: { id: paymentId },
        data: {
          verificationStatus: 'BOUNCED',
          reversedAt: now,
          reversalReason: reason.trim(),
          version: { increment: 1 },
        },
      });

      await tx.paymentAllocation.updateMany({
        where: { paymentId, status: 'ACTIVE' },
        data: {
          status: 'REVERSED',
          reversedAt: now,
          reversalReason: `Cheque bounced: ${reason.trim()}`,
        },
      });

      await this.auditService.record(tx, {
        actorId,
        actorType: 'OWNER',
        action: 'CHEQUE_BOUNCED',
        entityType: 'Payment',
        entityId: paymentId,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
        reason: reason.trim(),
      });

      return this.loadPaymentDto(tx, paymentId);
    });
  }

  async reversePayment(
    paymentId: string,
    reason: string,
    actorId: string,
    meta: RequestMetadata,
  ): Promise<PaymentDto> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "payments" WHERE id = ${paymentId}::uuid FOR UPDATE`;
      const existing = await tx.payment.findUnique({ where: { id: paymentId } });
      if (!existing) {
        throw new NotFoundException({ code: 'PAYMENT_NOT_FOUND', message: 'Payment not found.' });
      }
      if (existing.verificationStatus === 'REVERSED' || existing.verificationStatus === 'BOUNCED') {
        throw new ConflictException({
          code: 'INVALID_STATUS_TRANSITION',
          message: `Payment is already ${existing.verificationStatus}.`,
        });
      }

      const now = new Date();
      await tx.payment.update({
        where: { id: paymentId },
        data: {
          verificationStatus: 'REVERSED',
          reversedAt: now,
          reversalReason: reason.trim(),
          version: { increment: 1 },
        },
      });

      await tx.paymentAllocation.updateMany({
        where: { paymentId, status: 'ACTIVE' },
        data: {
          status: 'REVERSED',
          reversedAt: now,
          reversalReason: reason.trim(),
        },
      });

      await this.auditService.record(tx, {
        actorId,
        actorType: 'OWNER',
        action: 'PAYMENT_REVERSED',
        entityType: 'Payment',
        entityId: paymentId,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
        reason: reason.trim(),
      });

      return this.loadPaymentDto(tx, paymentId);
    });
  }

  async refundUnallocated(
    paymentId: string,
    rawAmount: string,
    reason: string,
    actorId: string,
    meta: RequestMetadata,
  ): Promise<PaymentDto> {
    const refundAmount = roundMoney(toDecimal(rawAmount, 'amount'));
    if (refundAmount.lte(0)) {
      throw new BadRequestException({
        code: 'INVALID_REFUND_AMOUNT',
        message: 'Refund amount must be greater than zero.',
      });
    }

    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "payments" WHERE id = ${paymentId}::uuid FOR UPDATE`;
      const dto = await this.loadPaymentDto(tx, paymentId);

      if (dto.verificationStatus !== 'VERIFIED') {
        throw new ConflictException({
          code: 'PAYMENT_NOT_VERIFIED',
          message: 'Only VERIFIED payments can issue refunds.',
        });
      }

      const available = new Decimal(dto.unallocatedBalance);
      if (refundAmount.gt(available)) {
        throw new ConflictException({
          code: 'REFUND_EXCEEDS_UNALLOCATED',
          message: `Refund (${refundAmount.toFixed(2)}) exceeds unallocated balance (${available.toFixed(2)}).`,
        });
      }

      const nextRefunded = new Decimal(dto.refundedAmount).plus(refundAmount);
      await tx.payment.update({
        where: { id: paymentId },
        data: {
          refundedAmount: new Prisma.Decimal(nextRefunded.toFixed(2)),
          version: { increment: 1 },
        },
      });

      await this.auditService.record(tx, {
        actorId,
        actorType: 'OWNER',
        action: 'PAYMENT_REFUNDED',
        entityType: 'Payment',
        entityId: paymentId,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
        reason: reason.trim(),
        metadata: { refundAmount: refundAmount.toFixed(2) },
      });

      return this.loadPaymentDto(tx, paymentId);
    });
  }

  async getById(id: string): Promise<PaymentDto> {
    return this.loadPaymentDto(this.prisma, id);
  }

  async list(query: ListPaymentsQueryDto): Promise<PaginatedResponse<PaymentDto>> {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 25;

    const where: Prisma.PaymentWhereInput = {
      ...(query.direction ? { direction: query.direction } : {}),
      ...(query.verificationStatus ? { verificationStatus: query.verificationStatus } : {}),
      ...(query.partyId ? { partyId: query.partyId } : {}),
      ...(query.fromDate || query.toDate
        ? {
            paymentDate: {
              ...(query.fromDate ? { gte: parseDateOnly(query.fromDate) } : {}),
              ...(query.toDate ? { lte: parseDateOnly(query.toDate) } : {}),
            },
          }
        : {}),
    };

    const [totalItems, rows] = await Promise.all([
      this.prisma.payment.count({ where }),
      this.prisma.payment.findMany({
        where,
        include: {
          party: true,
          allocations: {
            include: {
              purchase: { select: { id: true, supplierInvoiceNo: true } },
              sale: { select: { id: true, invoiceNumber: true, externalReference: true } },
            },
            orderBy: { createdAt: 'asc' },
          },
        },
        orderBy: [{ paymentDate: 'desc' }, { createdAt: 'desc' }],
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

  private async applyAllocationsInTx(
    tx: Prisma.TransactionClient,
    paymentId: string,
    allocations: PaymentAllocationInputDto[],
    actorId: string,
    meta: RequestMetadata,
  ): Promise<void> {
    await tx.$queryRaw`SELECT id FROM "payments" WHERE id = ${paymentId}::uuid FOR UPDATE`;

    const payment = await tx.payment.findUnique({
      where: { id: paymentId },
      include: { allocations: { where: { status: 'ACTIVE' } } },
    });

    if (!payment) {
      throw new NotFoundException({ code: 'PAYMENT_NOT_FOUND', message: 'Payment not found.' });
    }
    if (payment.verificationStatus === 'BOUNCED' || payment.verificationStatus === 'REVERSED') {
      throw new ConflictException({
        code: 'PAYMENT_NOT_ALLOCATABLE',
        message: `Cannot allocate payment with status ${payment.verificationStatus}.`,
      });
    }

    const existingAllocated = payment.allocations.reduce(
      (acc, a) => acc.plus(a.allocatedAmount.toFixed(2)),
      new Decimal(0),
    );
    const availablePaymentBalance = new Decimal(payment.amount.toFixed(2))
      .minus(payment.refundedAmount.toFixed(2))
      .minus(existingAllocated);

    let incomingTotal = new Decimal(0);

    for (const item of allocations) {
      const hasPurchase = Boolean(item.purchaseId);
      const hasSale = Boolean(item.saleId);
      if (hasPurchase === hasSale) {
        throw new BadRequestException({
          code: 'INVALID_ALLOCATION_TARGET',
          message: 'Each allocation must specify exactly one purchaseId or saleId.',
        });
      }

      const allocAmount = roundMoney(toDecimal(item.amount, 'allocation.amount'));
      if (allocAmount.lte(0)) {
        throw new BadRequestException({
          code: 'INVALID_ALLOCATION_AMOUNT',
          message: 'Allocation amount must be greater than zero.',
        });
      }

      incomingTotal = incomingTotal.plus(allocAmount);

      if (item.purchaseId) {
        if (payment.direction !== 'OUTBOUND') {
          throw new BadRequestException({
            code: 'DIRECTION_MISMATCH',
            message: 'Purchase allocations require an OUTBOUND payment.',
          });
        }
        await tx.$queryRaw`SELECT id FROM "purchases" WHERE id = ${item.purchaseId}::uuid FOR UPDATE`;
        const purchase = await tx.purchase.findUnique({
          where: { id: item.purchaseId },
          include: {
            allocations: { where: { status: 'ACTIVE' }, include: { payment: true } },
          },
        });
        if (!purchase || purchase.status !== 'POSTED') {
          throw new ConflictException({
            code: 'INVOICE_NOT_POSTED',
            message: 'Payments can only be allocated to POSTED purchases.',
          });
        }
        if (purchase.supplierId !== payment.partyId) {
          throw new BadRequestException({
            code: 'PARTY_MISMATCH',
            message: 'Payment party does not match purchase supplier.',
          });
        }
        const alreadyAllocated = purchase.allocations
          .filter(
            (a) =>
              a.payment.verificationStatus === 'VERIFIED' ||
              a.payment.verificationStatus === 'PENDING_CLEARING',
          )
          .reduce((acc, a) => acc.plus(a.allocatedAmount.toFixed(2)), new Decimal(0));
        const remainingInvoice = new Decimal(purchase.totalAmount.toFixed(2)).minus(
          alreadyAllocated,
        );
        if (allocAmount.gt(remainingInvoice)) {
          throw new ConflictException({
            code: 'INVOICE_OVER_ALLOCATION',
            message: `Allocation (${allocAmount.toFixed(2)}) exceeds remaining purchase balance (${remainingInvoice.toFixed(2)}).`,
          });
        }

        await tx.paymentAllocation.create({
          data: {
            paymentId,
            purchaseId: item.purchaseId,
            allocatedAmount: new Prisma.Decimal(allocAmount.toFixed(2)),
          },
        });
      } else if (item.saleId) {
        if (payment.direction !== 'INBOUND') {
          throw new BadRequestException({
            code: 'DIRECTION_MISMATCH',
            message: 'Sale allocations require an INBOUND receipt.',
          });
        }
        await tx.$queryRaw`SELECT id FROM "sales" WHERE id = ${item.saleId}::uuid FOR UPDATE`;
        const sale = await tx.sale.findUnique({
          where: { id: item.saleId },
          include: {
            allocations: { where: { status: 'ACTIVE' }, include: { payment: true } },
          },
        });
        if (!sale || sale.status !== 'POSTED') {
          throw new ConflictException({
            code: 'INVOICE_NOT_POSTED',
            message: 'Receipts can only be allocated to POSTED sales.',
          });
        }
        if (sale.customerId !== payment.partyId) {
          throw new BadRequestException({
            code: 'PARTY_MISMATCH',
            message: 'Receipt party does not match sale customer.',
          });
        }
        const alreadyAllocated = sale.allocations
          .filter(
            (a) =>
              a.payment.verificationStatus === 'VERIFIED' ||
              a.payment.verificationStatus === 'PENDING_CLEARING',
          )
          .reduce((acc, a) => acc.plus(a.allocatedAmount.toFixed(2)), new Decimal(0));
        const remainingInvoice = new Decimal(sale.totalAmount.toFixed(2)).minus(alreadyAllocated);
        if (allocAmount.gt(remainingInvoice)) {
          throw new ConflictException({
            code: 'INVOICE_OVER_ALLOCATION',
            message: `Allocation (${allocAmount.toFixed(2)}) exceeds remaining sale balance (${remainingInvoice.toFixed(2)}).`,
          });
        }

        await tx.paymentAllocation.create({
          data: {
            paymentId,
            saleId: item.saleId,
            allocatedAmount: new Prisma.Decimal(allocAmount.toFixed(2)),
          },
        });
      }
    }

    if (incomingTotal.gt(availablePaymentBalance)) {
      throw new ConflictException({
        code: 'PAYMENT_OVER_ALLOCATION',
        message: `Total allocation (${incomingTotal.toFixed(2)}) exceeds available payment balance (${availablePaymentBalance.toFixed(2)}).`,
      });
    }

    await this.auditService.record(tx, {
      actorId,
      actorType: 'OWNER',
      action: 'PAYMENT_ALLOCATED',
      entityType: 'Payment',
      entityId: paymentId,
      requestId: meta.requestId,
      ipAddress: meta.ipAddress,
      metadata: {
        allocationCount: allocations.length,
        allocatedTotal: incomingTotal.toFixed(2),
      },
    });
  }

  private async loadPaymentDto(
    db: PrismaService | Prisma.TransactionClient,
    id: string,
  ): Promise<PaymentDto> {
    const row = await db.payment.findUnique({
      where: { id },
      include: {
        party: true,
        allocations: {
          include: {
            purchase: { select: { id: true, supplierInvoiceNo: true } },
            sale: { select: { id: true, invoiceNumber: true, externalReference: true } },
          },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
    if (!row) {
      throw new NotFoundException({ code: 'PAYMENT_NOT_FOUND', message: 'Payment not found.' });
    }
    return this.toDto(row);
  }

  private toDto(row: PaymentWithRelations): PaymentDto {
    const amount = new Decimal(row.amount.toFixed(2));
    const refunded = new Decimal(row.refundedAmount.toFixed(2));
    const allocated = row.allocations
      .filter((a) => a.status === 'ACTIVE')
      .reduce((acc, a) => acc.plus(a.allocatedAmount.toFixed(2)), new Decimal(0));

    const isInvalidState =
      row.verificationStatus === 'BOUNCED' || row.verificationStatus === 'REVERSED';
    const unallocated = isInvalidState
      ? new Decimal(0)
      : Decimal.max(0, amount.minus(refunded).minus(allocated));

    const allocationsDto: PaymentAllocationDto[] = row.allocations.map((a) => ({
      id: a.id,
      paymentId: a.paymentId,
      purchaseId: a.purchaseId,
      saleId: a.saleId,
      invoiceReference:
        a.purchase?.supplierInvoiceNo ?? a.sale?.invoiceNumber ?? a.sale?.externalReference ?? null,
      allocatedAmount: a.allocatedAmount.toFixed(2),
      status: a.status,
      reversalReason: a.reversalReason,
      createdAt: a.createdAt.toISOString(),
    }));

    return {
      id: row.id,
      direction: row.direction,
      partyId: row.partyId,
      partyName: row.party.name,
      paymentDate: formatDateOnly(row.paymentDate),
      amount: amount.toFixed(2),
      allocatedAmount: allocated.toFixed(2),
      refundedAmount: refunded.toFixed(2),
      unallocatedBalance: unallocated.toFixed(2),
      mode: row.mode,
      referenceNo: row.referenceNo,
      accountLabel: row.accountLabel,
      notes: row.notes,
      verificationStatus: row.verificationStatus,
      clearedAt: row.clearedAt ? row.clearedAt.toISOString() : null,
      reversedAt: row.reversedAt ? row.reversedAt.toISOString() : null,
      reversalReason: row.reversalReason,
      linkedBankTransactionId: row.linkedBankTransactionId,
      allocations: allocationsDto,
      version: row.version,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }
}
