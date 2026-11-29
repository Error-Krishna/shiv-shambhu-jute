import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { ExpenseCategoryDto, ExpenseDto, PaginatedResponse } from '@jute/contracts';
import { Prisma, type Expense, type ExpenseCategory, type ExpensePayment } from '@prisma/client';
import Decimal from 'decimal.js';
import { IdempotencyService } from '../../common/finance/idempotency.service';
import { roundMoney, toDecimal } from '../../common/finance/money';
import {
  deriveInvoicePaymentSummary,
  formatDateOnly,
  parseDateOnly,
} from '../../common/finance/payment-status';
import {
  deletePrivateFileIfExists,
  readPrivateFile,
  savePrivateReceipt,
  type UploadedBinaryFile,
} from '../../common/storage/private-storage.helper';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import type { RequestMetadata } from '../auth/auth.service';
import type {
  CreateExpenseCategoryDto,
  CreateExpenseDto,
  ListExpensesQueryDto,
  RecordExpensePaymentDto,
  UpdateExpenseCategoryDto,
  UpdateExpenseDto,
} from './dto/expenses.dto';

type ExpenseWithRelations = Expense & {
  category: ExpenseCategory;
  payments: ExpensePayment[];
};

@Injectable()
export class ExpensesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly idempotency: IdempotencyService,
  ) {}

  async listCategories(includeInactive = false): Promise<ExpenseCategoryDto[]> {
    const rows = await this.prisma.expenseCategory.findMany({
      where: includeInactive ? undefined : { isActive: true },
      orderBy: { name: 'asc' },
    });
    return rows.map((row) => this.mapCategory(row));
  }

  async createCategory(
    dto: CreateExpenseCategoryDto,
    actorId: string,
    meta: RequestMetadata,
  ): Promise<ExpenseCategoryDto> {
    const name = dto.name.trim();
    const description = dto.description?.trim() || null;

    return this.prisma.$transaction(async (tx) => {
      let created: ExpenseCategory;
      try {
        created = await tx.expenseCategory.create({
          data: { name, description, isActive: true },
        });
      } catch (err) {
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
          throw new ConflictException({
            code: 'EXPENSE_CATEGORY_EXISTS',
            message: 'An expense category with this name already exists',
          });
        }
        throw err;
      }

      await this.auditService.record(tx, {
        actorId,
        actorType: 'OWNER',
        action: 'EXPENSE_CATEGORY_CREATED',
        entityType: 'expense_category',
        entityId: created.id,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
        metadata: { name },
      });

      return this.mapCategory(created);
    });
  }

  async updateCategory(
    id: string,
    dto: UpdateExpenseCategoryDto,
    actorId: string,
    meta: RequestMetadata,
  ): Promise<ExpenseCategoryDto> {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.expenseCategory.findUnique({ where: { id } });
      if (!existing) {
        throw new NotFoundException({
          code: 'EXPENSE_CATEGORY_NOT_FOUND',
          message: 'Expense category not found',
        });
      }

      const data: Prisma.ExpenseCategoryUpdateInput = {};
      if (dto.name !== undefined) data.name = dto.name.trim();
      if (dto.description !== undefined) data.description = dto.description?.trim() || null;
      if (dto.isActive !== undefined) data.isActive = dto.isActive;

      let updated: ExpenseCategory;
      try {
        updated = await tx.expenseCategory.update({ where: { id }, data });
      } catch (err) {
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
          throw new ConflictException({
            code: 'EXPENSE_CATEGORY_EXISTS',
            message: 'An expense category with this name already exists',
          });
        }
        throw err;
      }

      await this.auditService.record(tx, {
        actorId,
        actorType: 'OWNER',
        action: 'EXPENSE_CATEGORY_UPDATED',
        entityType: 'expense_category',
        entityId: id,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
        metadata: { name: updated.name, isActive: updated.isActive },
      });

      return this.mapCategory(updated);
    });
  }

  async list(query: ListExpensesQueryDto): Promise<PaginatedResponse<ExpenseDto>> {
    const where: Prisma.ExpenseWhereInput = {};
    if (query.categoryId) where.categoryId = query.categoryId;
    if (query.status) where.status = query.status;
    if (query.fromDate || query.toDate) {
      where.expenseDate = {
        gte: query.fromDate ? parseDateOnly(query.fromDate) : undefined,
        lte: query.toDate ? parseDateOnly(query.toDate) : undefined,
      };
    }
    if (query.search?.trim()) {
      const term = query.search.trim();
      where.OR = [
        { payeeName: { contains: term, mode: 'insensitive' } },
        { description: { contains: term, mode: 'insensitive' } },
        { referenceNo: { contains: term, mode: 'insensitive' } },
      ];
    }

    const rows = await this.prisma.expense.findMany({
      where,
      include: { category: true, payments: true },
      orderBy: [{ expenseDate: 'desc' }, { createdAt: 'desc' }],
    });

    const mapped = rows.map((row) => this.mapExpense(row));
    const filtered = query.paymentStatus
      ? mapped.filter((item) => item.derivedPaymentStatus === query.paymentStatus)
      : mapped;

    const totalItems = filtered.length;
    const pageSize = query.limit;
    const offset = (query.page - 1) * pageSize;
    const items = filtered.slice(offset, offset + pageSize);

    return {
      items,
      meta: {
        page: query.page,
        pageSize,
        totalItems,
        totalPages: Math.max(1, Math.ceil(totalItems / pageSize)),
      },
    };
  }

  async getById(id: string): Promise<ExpenseDto> {
    const row = await this.prisma.expense.findUnique({
      where: { id },
      include: { category: true, payments: { orderBy: { paymentDate: 'asc' } } },
    });
    if (!row) {
      throw new NotFoundException({
        code: 'EXPENSE_NOT_FOUND',
        message: 'Expense not found',
      });
    }
    return this.mapExpense(row);
  }

  async createDraft(
    dto: CreateExpenseDto,
    actorId: string,
    meta: RequestMetadata,
  ): Promise<ExpenseDto> {
    const amount = this.parsePositiveAmount(dto.amount, 'amount');
    const expenseDate = parseDateOnly(dto.expenseDate);

    return this.prisma.$transaction(async (tx) => {
      await this.assertCategoryExistsAndActive(tx, dto.categoryId);
      if (dto.partyId) {
        await this.assertPartyExists(tx, dto.partyId);
      }

      const created = await tx.expense.create({
        data: {
          categoryId: dto.categoryId,
          partyId: dto.partyId ?? null,
          payeeName: dto.payeeName.trim(),
          expenseDate,
          description: dto.description.trim(),
          amount: amount.toFixed(2),
          paymentMode: dto.paymentMode,
          referenceNo: dto.referenceNo?.trim() || null,
          accountLabel: dto.accountLabel?.trim() || null,
          status: 'DRAFT',
        },
        include: { category: true, payments: true },
      });

      await this.auditService.record(tx, {
        actorId,
        actorType: 'OWNER',
        action: 'EXPENSE_CREATED',
        entityType: 'expense',
        entityId: created.id,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
        metadata: { amount: created.amount.toFixed(2), payeeName: created.payeeName },
      });

      return this.mapExpense(created);
    });
  }

  async updateDraft(
    id: string,
    dto: UpdateExpenseDto,
    actorId: string,
    meta: RequestMetadata,
  ): Promise<ExpenseDto> {
    return this.prisma.$transaction(async (tx) => {
      const existing = await this.lockExpense(tx, id);
      if (existing.status !== 'DRAFT') {
        throw new ConflictException({
          code: 'EXPENSE_IMMUTABLE_AFTER_POST',
          message: 'Only DRAFT expenses can be edited; use cancel or payment recording instead',
        });
      }
      if (existing.version !== dto.version) {
        throw new ConflictException({
          code: 'VERSION_CONFLICT',
          message: 'Expense was modified by another request',
        });
      }

      if (dto.categoryId !== undefined) {
        await this.assertCategoryExistsAndActive(tx, dto.categoryId);
      }
      if (dto.partyId) {
        await this.assertPartyExists(tx, dto.partyId);
      }

      const nextAmount =
        dto.amount !== undefined
          ? this.parsePositiveAmount(dto.amount, 'amount').toFixed(2)
          : undefined;

      const updated = await tx.expense.update({
        where: { id },
        data: {
          categoryId: dto.categoryId,
          partyId: dto.partyId === undefined ? undefined : dto.partyId,
          payeeName: dto.payeeName !== undefined ? dto.payeeName.trim() : undefined,
          expenseDate: dto.expenseDate !== undefined ? parseDateOnly(dto.expenseDate) : undefined,
          description: dto.description !== undefined ? dto.description.trim() : undefined,
          amount: nextAmount,
          paymentMode: dto.paymentMode,
          referenceNo: dto.referenceNo === undefined ? undefined : dto.referenceNo?.trim() || null,
          accountLabel:
            dto.accountLabel === undefined ? undefined : dto.accountLabel?.trim() || null,
          version: { increment: 1 },
        },
        include: { category: true, payments: { orderBy: { paymentDate: 'asc' } } },
      });

      await this.auditService.record(tx, {
        actorId,
        actorType: 'OWNER',
        action: 'EXPENSE_UPDATED',
        entityType: 'expense',
        entityId: id,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
        metadata: { version: updated.version },
      });

      return this.mapExpense(updated);
    });
  }

  async post(
    id: string,
    actorId: string,
    meta: RequestMetadata,
    idempotencyKey?: string,
  ): Promise<ExpenseDto> {
    return this.idempotency.execute(
      idempotencyKey,
      `EXPENSE_POST:${id}`,
      { id },
      200,
      async (tx) => {
        const existing = await this.lockExpense(tx, id);
        if (existing.status !== 'DRAFT') {
          throw new ConflictException({
            code: 'EXPENSE_NOT_DRAFT',
            message: `Cannot post expense in ${existing.status} state`,
          });
        }

        const posted = await tx.expense.update({
          where: { id },
          data: {
            status: 'POSTED',
            postedAt: new Date(),
            version: { increment: 1 },
          },
          include: { category: true, payments: { orderBy: { paymentDate: 'asc' } } },
        });

        await this.auditService.record(tx, {
          actorId,
          actorType: 'OWNER',
          action: 'EXPENSE_POSTED',
          entityType: 'expense',
          entityId: id,
          requestId: meta.requestId,
          ipAddress: meta.ipAddress,
          metadata: { amount: posted.amount.toFixed(2), payeeName: posted.payeeName },
        });

        return this.mapExpense(posted);
      },
    );
  }

  async cancel(
    id: string,
    reason: string,
    actorId: string,
    meta: RequestMetadata,
  ): Promise<ExpenseDto> {
    const cleanReason = reason.trim();
    return this.prisma.$transaction(async (tx) => {
      const existing = await this.lockExpense(tx, id);
      if (existing.status === 'CANCELLED') {
        throw new ConflictException({
          code: 'EXPENSE_ALREADY_CANCELLED',
          message: 'Expense is already cancelled',
        });
      }

      const paymentSum = await tx.expensePayment.aggregate({
        where: { expenseId: id },
        _sum: { amount: true },
      });
      const paidTotal = new Decimal(paymentSum._sum.amount?.toString() ?? '0');
      if (paidTotal.gt(0)) {
        throw new ConflictException({
          code: 'EXPENSE_HAS_PAYMENTS',
          message: 'Cannot cancel an expense with recorded payments',
        });
      }

      const cancelled = await tx.expense.update({
        where: { id },
        data: {
          status: 'CANCELLED',
          cancelledAt: new Date(),
          cancellationReason: cleanReason,
          version: { increment: 1 },
        },
        include: { category: true, payments: { orderBy: { paymentDate: 'asc' } } },
      });

      await this.auditService.record(tx, {
        actorId,
        actorType: 'OWNER',
        action: 'EXPENSE_CANCELLED',
        entityType: 'expense',
        entityId: id,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
        reason: cleanReason,
      });

      return this.mapExpense(cancelled);
    });
  }

  async recordPayment(
    expenseId: string,
    dto: RecordExpensePaymentDto,
    actorId: string,
    meta: RequestMetadata,
    idempotencyKey?: string,
  ): Promise<ExpenseDto> {
    const payAmount = this.parsePositiveAmount(dto.amount, 'amount');
    const paymentDate = parseDateOnly(dto.paymentDate);

    return this.idempotency.execute(
      idempotencyKey,
      `EXPENSE_PAYMENT:${expenseId}`,
      dto,
      200,
      async (tx) => {
        const expense = await this.lockExpense(tx, expenseId);
        if (expense.status !== 'POSTED') {
          throw new ConflictException({
            code: 'EXPENSE_NOT_POSTED',
            message: 'Payments can only be recorded against POSTED expenses',
          });
        }

        const existingPayments = await tx.expensePayment.findMany({
          where: { expenseId },
        });
        const paidSoFar = existingPayments.reduce(
          (sum, row) => sum.plus(row.amount.toString()),
          new Decimal(0),
        );
        const totalAmount = new Decimal(expense.amount.toString());

        if (paidSoFar.plus(payAmount).gt(totalAmount)) {
          throw new BadRequestException({
            code: 'EXPENSE_OVERPAYMENT_REJECTED',
            message: `Payment of ${payAmount.toFixed(2)} exceeds remaining expense balance ${totalAmount.minus(paidSoFar).toFixed(2)}`,
          });
        }

        const createdPayment = await tx.expensePayment.create({
          data: {
            expenseId,
            paymentDate,
            amount: payAmount.toFixed(2),
            mode: dto.mode,
            referenceNo: dto.referenceNo?.trim() || null,
            notes: dto.notes?.trim() || null,
          },
        });

        await this.auditService.record(tx, {
          actorId,
          actorType: 'OWNER',
          action: 'EXPENSE_PAYMENT_RECORDED',
          entityType: 'expense_payment',
          entityId: createdPayment.id,
          requestId: meta.requestId,
          ipAddress: meta.ipAddress,
          metadata: {
            expenseId,
            amount: payAmount.toFixed(2),
            mode: dto.mode,
          },
        });

        const reloaded = await tx.expense.findUniqueOrThrow({
          where: { id: expenseId },
          include: { category: true, payments: { orderBy: { paymentDate: 'asc' } } },
        });

        return this.mapExpense(reloaded);
      },
    );
  }

  async uploadAttachment(
    id: string,
    file: UploadedBinaryFile,
    actorId: string,
    meta: RequestMetadata,
  ): Promise<ExpenseDto> {
    const existing = await this.prisma.expense.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException({
        code: 'EXPENSE_NOT_FOUND',
        message: 'Expense not found',
      });
    }
    if (existing.status === 'CANCELLED') {
      throw new ConflictException({
        code: 'EXPENSE_CANCELLED',
        message: 'Cannot attach receipt to a cancelled expense',
      });
    }

    const stored = await savePrivateReceipt(file);
    try {
      const updated = await this.prisma.$transaction(async (tx) => {
        const locked = await this.lockExpense(tx, id);
        const saved = await tx.expense.update({
          where: { id },
          data: {
            attachmentName: stored.originalName,
            attachmentStorageKey: stored.storageKey,
            attachmentMimeType: stored.mimeType,
            version: { increment: 1 },
          },
          include: { category: true, payments: { orderBy: { paymentDate: 'asc' } } },
        });

        await this.auditService.record(tx, {
          actorId,
          actorType: 'OWNER',
          action: 'EXPENSE_ATTACHMENT_UPLOADED',
          entityType: 'expense',
          entityId: id,
          requestId: meta.requestId,
          ipAddress: meta.ipAddress,
          metadata: { filename: stored.originalName, mimeType: stored.mimeType },
        });

        if (locked.attachmentStorageKey && locked.attachmentStorageKey !== stored.storageKey) {
          await deletePrivateFileIfExists(locked.attachmentStorageKey);
        }

        return saved;
      });

      return this.mapExpense(updated);
    } catch (err) {
      await deletePrivateFileIfExists(stored.storageKey);
      throw err;
    }
  }

  async getAttachment(id: string): Promise<{ filename: string; mimeType: string; buffer: Buffer }> {
    const expense = await this.prisma.expense.findUnique({ where: { id } });
    if (!expense) {
      throw new NotFoundException({
        code: 'EXPENSE_NOT_FOUND',
        message: 'Expense not found',
      });
    }
    if (!expense.attachmentStorageKey || !expense.attachmentMimeType) {
      throw new NotFoundException({
        code: 'EXPENSE_ATTACHMENT_NOT_FOUND',
        message: 'This expense does not have a receipt attachment',
      });
    }

    const buffer = await readPrivateFile(expense.attachmentStorageKey);
    return {
      filename: expense.attachmentName || 'receipt',
      mimeType: expense.attachmentMimeType,
      buffer,
    };
  }

  private async assertCategoryExistsAndActive(
    tx: Prisma.TransactionClient,
    categoryId: string,
  ): Promise<ExpenseCategory> {
    const cat = await tx.expenseCategory.findUnique({ where: { id: categoryId } });
    if (!cat) {
      throw new NotFoundException({
        code: 'EXPENSE_CATEGORY_NOT_FOUND',
        message: 'Expense category not found',
      });
    }
    if (!cat.isActive) {
      throw new BadRequestException({
        code: 'EXPENSE_CATEGORY_INACTIVE',
        message: 'Selected expense category is inactive',
      });
    }
    return cat;
  }

  private async assertPartyExists(tx: Prisma.TransactionClient, partyId: string): Promise<void> {
    const party = await tx.party.findUnique({ where: { id: partyId } });
    if (!party || !party.isActive) {
      throw new BadRequestException({
        code: 'INVALID_PARTY',
        message: 'Referenced party does not exist or is inactive',
      });
    }
  }

  private async lockExpense(tx: Prisma.TransactionClient, id: string): Promise<Expense> {
    const rows = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM expenses WHERE id = ${id}::uuid FOR UPDATE
    `;
    if (rows.length === 0) {
      throw new NotFoundException({
        code: 'EXPENSE_NOT_FOUND',
        message: 'Expense not found',
      });
    }
    return tx.expense.findUniqueOrThrow({ where: { id } });
  }

  private parsePositiveAmount(raw: string, fieldName: string): Decimal {
    const rounded = roundMoney(toDecimal(raw, fieldName, false));
    if (rounded.lte(0)) {
      throw new BadRequestException({
        code: 'INVALID_AMOUNT',
        message: `${fieldName} must be greater than zero`,
      });
    }
    return rounded;
  }

  private mapCategory(row: ExpenseCategory): ExpenseCategoryDto {
    return {
      id: row.id,
      name: row.name,
      description: row.description,
      isActive: row.isActive,
      createdAt: row.createdAt.toISOString(),
    };
  }

  private mapExpense(row: ExpenseWithRelations): ExpenseDto {
    const totalStr = row.amount.toFixed(2);
    const paidSum = row.payments.reduce(
      (sum, payment) => sum.plus(payment.amount.toString()),
      new Decimal(0),
    );
    const summary = deriveInvoicePaymentSummary({
      status: row.status,
      totalAmount: totalStr,
      settledAmount: paidSum.toFixed(2),
      pendingClearingAmount: '0.00',
      dueDate: null,
    });

    return {
      id: row.id,
      categoryId: row.categoryId,
      categoryName: row.category.name,
      partyId: row.partyId,
      payeeName: row.payeeName,
      expenseDate: formatDateOnly(row.expenseDate),
      description: row.description,
      amount: totalStr,
      paidAmount: summary.settledAmount,
      outstandingAmount: summary.outstandingAmount,
      derivedPaymentStatus: summary.derivedPaymentStatus,
      paymentMode: row.paymentMode,
      referenceNo: row.referenceNo,
      accountLabel: row.accountLabel,
      attachmentName: row.attachmentName,
      hasAttachment: Boolean(row.attachmentStorageKey),
      status: row.status,
      linkedBankTransactionId: row.linkedBankTransactionId,
      postedAt: row.postedAt ? row.postedAt.toISOString() : null,
      cancelledAt: row.cancelledAt ? row.cancelledAt.toISOString() : null,
      cancellationReason: row.cancellationReason,
      version: row.version,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }
}
