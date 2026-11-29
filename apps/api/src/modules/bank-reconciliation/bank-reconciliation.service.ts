import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  BankAccountDto,
  BankConnectionDto,
  BankMatchSuggestionDto,
  BankStatementPreviewDto,
  BankTransactionDto,
  BankTxDirection,
  PaginatedResponse,
} from '@jute/contracts';
import {
  Prisma,
  type BankAccount,
  type BankConnection,
  type BankMatch,
  type BankTransaction,
} from '@prisma/client';
import Decimal from 'decimal.js';
import { formatDateOnly, parseDateOnly } from '../../common/finance/payment-status';
import {
  computeSha256,
  deletePrivateFileIfExists,
  savePrivateStatementFile,
  type UploadedBinaryFile,
} from '../../common/storage/private-storage.helper';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import type { RequestMetadata } from '../auth/auth.service';
import { AccountAggregatorSandboxProvider } from './bank-connectivity.provider';
import { computeBankDedupeFingerprint, parseBankStatementBuffer } from './bank-parser.helper';
import type {
  ConfirmBankMatchDto,
  CreateBankAccountDto,
  CreateBankConnectionDto,
  ListBankTransactionsQueryDto,
  ManualMatchBankTxDto,
  MarkNonBusinessDto,
  RejectBankMatchDto,
} from './dto/bank-reconciliation.dto';

export interface BankImportCommitResultDto {
  importId: string;
  fileName: string;
  totalRows: number;
  importedRows: number;
  duplicateRows: number;
  invalidRows: Array<{ rowNumber: number; error: string }>;
}

export interface BankSyncResultDto {
  connectionId: string;
  syncRunId: string;
  liveMode: boolean;
  status: string;
  fetchedCount: number;
  importedCount: number;
  duplicateCount: number;
  message: string;
}

type BankTxWithMatches = BankTransaction & { matches: BankMatch[] };

@Injectable()
export class BankReconciliationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly aaProvider: AccountAggregatorSandboxProvider,
  ) {}

  async listAccounts(): Promise<BankAccountDto[]> {
    const rows = await this.prisma.bankAccount.findMany({
      where: { isActive: true },
      orderBy: { accountLabel: 'asc' },
    });
    return rows.map((row) => this.mapAccount(row));
  }

  async createAccount(
    dto: CreateBankAccountDto,
    actorId: string,
    meta: RequestMetadata,
  ): Promise<BankAccountDto> {
    const maskedAccountNumber = this.maskAccountNumber(dto.maskedAccountNumber);
    const bankName = dto.bankName.trim();
    const accountLabel = dto.accountLabel.trim();

    return this.prisma.$transaction(async (tx) => {
      let created: BankAccount;
      try {
        created = await tx.bankAccount.create({
          data: {
            accountLabel,
            bankName,
            maskedAccountNumber,
            ifscCode: dto.ifscCode?.trim().toUpperCase() || null,
            accountType: dto.accountType ?? 'CURRENT',
            isActive: true,
          },
        });
      } catch (err) {
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
          throw new ConflictException({
            code: 'BANK_ACCOUNT_EXISTS',
            message: 'A bank account with this bank and masked account number already exists',
          });
        }
        throw err;
      }

      await this.auditService.record(tx, {
        actorId,
        actorType: 'OWNER',
        action: 'BANK_ACCOUNT_CREATED',
        entityType: 'bank_account',
        entityId: created.id,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
        metadata: { bankName, maskedAccountNumber },
      });

      return this.mapAccount(created);
    });
  }

  async previewImport(
    bankAccountId: string,
    file: UploadedBinaryFile,
  ): Promise<BankStatementPreviewDto> {
    await this.assertBankAccountExists(bankAccountId);
    const parsed = parseBankStatementBuffer(file.buffer, file.originalname, file.mimetype);
    const fileSha256 = computeSha256(file.buffer);

    const fingerprints = parsed.rows.map((row) => computeBankDedupeFingerprint(bankAccountId, row));
    const existing = await this.prisma.bankTransaction.findMany({
      where: {
        bankAccountId,
        dedupeFingerprint: { in: fingerprints.length > 0 ? fingerprints : ['__none__'] },
      },
      select: { dedupeFingerprint: true },
    });
    const existingSet = new Set(existing.map((e) => e.dedupeFingerprint));

    const seenInFile = new Set<string>();
    let duplicateRows = 0;
    const previewTransactions = parsed.rows.map((row) => {
      const fp = computeBankDedupeFingerprint(bankAccountId, row);
      const isDuplicate = existingSet.has(fp) || seenInFile.has(fp);
      seenInFile.add(fp);
      if (isDuplicate) duplicateRows += 1;

      return {
        rowNumber: row.rowNumber,
        transactionDate: row.transactionDate,
        description: row.description,
        referenceNo: row.referenceNo,
        direction: row.direction,
        amount: row.amount,
        isDuplicate,
      };
    });

    return {
      fileName: file.originalname,
      fileSha256,
      parserVersion: parsed.parserVersion,
      totalRows: parsed.totalRows,
      validRows: parsed.rows.length,
      duplicateRows,
      invalidRows: parsed.invalidRows,
      previewTransactions,
    };
  }

  async commitImport(
    bankAccountId: string,
    file: UploadedBinaryFile,
    actorId: string,
    meta: RequestMetadata,
  ): Promise<BankImportCommitResultDto> {
    await this.assertBankAccountExists(bankAccountId);
    const parsed = parseBankStatementBuffer(file.buffer, file.originalname, file.mimetype);
    const fileSha256 = computeSha256(file.buffer);

    const existingBatch = await this.prisma.bankStatementImport.findUnique({
      where: {
        bankAccountId_fileSha256: { bankAccountId, fileSha256 },
      },
    });
    if (existingBatch) {
      throw new ConflictException({
        code: 'DUPLICATE_STATEMENT_FILE',
        message: 'This bank statement file has already been imported for this account',
      });
    }

    const stored = await savePrivateStatementFile(file.buffer, parsed.ext);
    try {
      const result = await this.prisma.$transaction(async (tx) => {
        const importBatch = await tx.bankStatementImport.create({
          data: {
            bankAccountId,
            fileName: file.originalname.slice(0, 255),
            fileSha256: stored.sha256,
            storageKey: stored.storageKey,
            parserVersion: parsed.parserVersion,
            totalRows: parsed.totalRows,
            importedRows: 0,
            duplicateRows: 0,
          },
        });

        const { importedCount, duplicateCount } = await this.ingestParsedRows(
          tx,
          bankAccountId,
          importBatch.id,
          parsed.rows.map((r) => ({
            ...r,
            sourceRowNumber: r.rowNumber,
            providerTxId: null,
          })),
        );

        await tx.bankStatementImport.update({
          where: { id: importBatch.id },
          data: {
            importedRows: importedCount,
            duplicateRows: duplicateCount,
          },
        });

        await this.auditService.record(tx, {
          actorId,
          actorType: 'OWNER',
          action: 'BANK_STATEMENT_IMPORTED',
          entityType: 'bank_statement_import',
          entityId: importBatch.id,
          requestId: meta.requestId,
          ipAddress: meta.ipAddress,
          metadata: {
            bankAccountId,
            fileName: file.originalname,
            importedCount,
            duplicateCount,
          },
        });

        return {
          importId: importBatch.id,
          fileName: importBatch.fileName,
          totalRows: parsed.totalRows,
          importedRows: importedCount,
          duplicateRows: duplicateCount,
          invalidRows: parsed.invalidRows,
        };
      });

      return result;
    } catch (err) {
      await deletePrivateFileIfExists(stored.storageKey);
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new ConflictException({
          code: 'DUPLICATE_STATEMENT_FILE',
          message: 'This bank statement file has already been imported for this account',
        });
      }
      throw err;
    }
  }

  async listTransactions(
    query: ListBankTransactionsQueryDto,
  ): Promise<PaginatedResponse<BankTransactionDto>> {
    const where: Prisma.BankTransactionWhereInput = {};
    if (query.bankAccountId) where.bankAccountId = query.bankAccountId;
    if (query.importState) where.importState = query.importState;
    if (query.direction) where.direction = query.direction;
    if (query.fromDate || query.toDate) {
      where.transactionDate = {
        gte: query.fromDate ? parseDateOnly(query.fromDate) : undefined,
        lte: query.toDate ? parseDateOnly(query.toDate) : undefined,
      };
    }

    const totalItems = await this.prisma.bankTransaction.count({ where });
    const rows = await this.prisma.bankTransaction.findMany({
      where,
      include: { matches: { orderBy: { confidenceScore: 'desc' } } },
      orderBy: [{ transactionDate: 'desc' }, { createdAt: 'desc' }],
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    });

    const items = await Promise.all(rows.map((row) => this.mapTransaction(row)));
    return {
      items,
      meta: {
        page: query.page,
        pageSize: query.limit,
        totalItems,
        totalPages: Math.max(1, Math.ceil(totalItems / query.limit)),
      },
    };
  }

  async confirmMatch(
    txId: string,
    dto: ConfirmBankMatchDto,
    actorId: string,
    meta: RequestMetadata,
  ): Promise<BankTransactionDto> {
    const updated = await this.prisma.$transaction(async (tx) => {
      const bankTx = await this.lockBankTransaction(tx, txId);
      if (bankTx.importState === 'CONFIRMED') {
        throw new ConflictException({
          code: 'BANK_TX_ALREADY_CONFIRMED',
          message: 'Bank transaction is already confirmed against a ledger entry',
        });
      }

      const match = await tx.bankMatch.findFirst({
        where: { id: dto.matchId, bankTransactionId: txId },
      });
      if (!match) {
        throw new NotFoundException({
          code: 'BANK_MATCH_NOT_FOUND',
          message: 'Match suggestion not found for this bank transaction',
        });
      }

      await this.linkTargetRecord(tx, txId, match.targetType, match.targetId);

      await tx.bankMatch.update({
        where: { id: match.id },
        data: {
          decision: 'CONFIRMED',
          decidedById: actorId,
          decidedAt: new Date(),
        },
      });
      await tx.bankMatch.updateMany({
        where: { bankTransactionId: txId, id: { not: match.id }, decision: 'SUGGESTED' },
        data: {
          decision: 'REJECTED',
          decisionReason: 'Superseded by another confirmed match',
          decidedById: actorId,
          decidedAt: new Date(),
        },
      });

      const saved = await tx.bankTransaction.update({
        where: { id: txId },
        data: {
          importState: 'CONFIRMED',
          linkedPaymentId: match.targetType === 'PAYMENT' ? match.targetId : null,
          linkedExpenseId: match.targetType === 'EXPENSE' ? match.targetId : null,
        },
        include: { matches: { orderBy: { confidenceScore: 'desc' } } },
      });

      await this.auditService.record(tx, {
        actorId,
        actorType: 'OWNER',
        action: 'BANK_MATCH_CONFIRMED',
        entityType: 'bank_transaction',
        entityId: txId,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
        metadata: {
          matchId: match.id,
          targetType: match.targetType,
          targetId: match.targetId,
        },
      });

      return saved;
    });

    return this.mapTransaction(updated);
  }

  async manualMatch(
    txId: string,
    dto: ManualMatchBankTxDto,
    actorId: string,
    meta: RequestMetadata,
  ): Promise<BankTransactionDto> {
    const updated = await this.prisma.$transaction(async (tx) => {
      const bankTx = await this.lockBankTransaction(tx, txId);
      if (bankTx.importState === 'CONFIRMED') {
        throw new ConflictException({
          code: 'BANK_TX_ALREADY_CONFIRMED',
          message: 'Bank transaction is already confirmed',
        });
      }

      await this.linkTargetRecord(tx, txId, dto.targetType, dto.targetId);

      await tx.bankMatch.updateMany({
        where: { bankTransactionId: txId, decision: 'SUGGESTED' },
        data: {
          decision: 'REJECTED',
          decisionReason: 'Superseded by manual owner match',
          decidedById: actorId,
          decidedAt: new Date(),
        },
      });

      await tx.bankMatch.create({
        data: {
          bankTransactionId: txId,
          targetType: dto.targetType,
          targetId: dto.targetId,
          confidenceScore: 100,
          matchReasons: ['Manual owner confirmation'],
          decision: 'CONFIRMED',
          decisionReason: dto.reason?.trim() || 'Manually matched by owner',
          decidedById: actorId,
          decidedAt: new Date(),
        },
      });

      const saved = await tx.bankTransaction.update({
        where: { id: txId },
        data: {
          importState: 'CONFIRMED',
          linkedPaymentId: dto.targetType === 'PAYMENT' ? dto.targetId : null,
          linkedExpenseId: dto.targetType === 'EXPENSE' ? dto.targetId : null,
        },
        include: { matches: { orderBy: { confidenceScore: 'desc' } } },
      });

      await this.auditService.record(tx, {
        actorId,
        actorType: 'OWNER',
        action: 'BANK_MATCH_MANUAL',
        entityType: 'bank_transaction',
        entityId: txId,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
        metadata: { targetType: dto.targetType, targetId: dto.targetId },
        reason: dto.reason?.trim() || undefined,
      });

      return saved;
    });

    return this.mapTransaction(updated);
  }

  async rejectMatch(
    txId: string,
    dto: RejectBankMatchDto,
    actorId: string,
    meta: RequestMetadata,
  ): Promise<BankTransactionDto> {
    const cleanReason = dto.reason.trim();
    const updated = await this.prisma.$transaction(async (tx) => {
      const bankTx = await this.lockBankTransaction(tx, txId);
      if (bankTx.importState === 'CONFIRMED') {
        throw new ConflictException({
          code: 'BANK_TX_ALREADY_CONFIRMED',
          message: 'Cannot reject suggestion on an already confirmed bank transaction',
        });
      }

      const match = await tx.bankMatch.findFirst({
        where: { id: dto.matchId, bankTransactionId: txId },
      });
      if (!match) {
        throw new NotFoundException({
          code: 'BANK_MATCH_NOT_FOUND',
          message: 'Match suggestion not found',
        });
      }

      await tx.bankMatch.update({
        where: { id: match.id },
        data: {
          decision: 'REJECTED',
          decisionReason: cleanReason,
          decidedById: actorId,
          decidedAt: new Date(),
        },
      });

      const remainingSuggested = await tx.bankMatch.count({
        where: { bankTransactionId: txId, decision: 'SUGGESTED' },
      });

      const saved = await tx.bankTransaction.update({
        where: { id: txId },
        data: {
          importState: remainingSuggested > 0 ? 'MATCH_SUGGESTED' : 'NEEDS_REVIEW',
        },
        include: { matches: { orderBy: { confidenceScore: 'desc' } } },
      });

      await this.auditService.record(tx, {
        actorId,
        actorType: 'OWNER',
        action: 'BANK_MATCH_REJECTED',
        entityType: 'bank_transaction',
        entityId: txId,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
        reason: cleanReason,
        metadata: { matchId: match.id },
      });

      return saved;
    });

    return this.mapTransaction(updated);
  }

  async markNonBusiness(
    txId: string,
    dto: MarkNonBusinessDto,
    actorId: string,
    meta: RequestMetadata,
  ): Promise<BankTransactionDto> {
    const cleanReason = dto.reason.trim();
    const updated = await this.prisma.$transaction(async (tx) => {
      const bankTx = await this.lockBankTransaction(tx, txId);
      if (bankTx.importState === 'CONFIRMED') {
        throw new ConflictException({
          code: 'BANK_TX_ALREADY_CONFIRMED',
          message: 'Cannot mark confirmed transaction as non-business',
        });
      }

      await tx.bankMatch.updateMany({
        where: { bankTransactionId: txId, decision: 'SUGGESTED' },
        data: {
          decision: 'REJECTED',
          decisionReason: cleanReason,
          decidedById: actorId,
          decidedAt: new Date(),
        },
      });

      const saved = await tx.bankTransaction.update({
        where: { id: txId },
        data: {
          importState: 'REJECTED',
          notes: cleanReason,
        },
        include: { matches: { orderBy: { confidenceScore: 'desc' } } },
      });

      await this.auditService.record(tx, {
        actorId,
        actorType: 'OWNER',
        action: 'BANK_TX_MARKED_NON_BUSINESS',
        entityType: 'bank_transaction',
        entityId: txId,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
        reason: cleanReason,
      });

      return saved;
    });

    return this.mapTransaction(updated);
  }

  async listConnections(): Promise<BankConnectionDto[]> {
    const rows = await this.prisma.bankConnection.findMany({
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((row) => this.mapConnection(row));
  }

  async createConnection(
    dto: CreateBankConnectionDto,
    actorId: string,
    meta: RequestMetadata,
  ): Promise<BankConnectionDto> {
    await this.assertBankAccountExists(dto.bankAccountId);
    const handle = this.aaProvider.createConsentHandle(dto.bankAccountId);

    return this.prisma.$transaction(async (tx) => {
      const created = await tx.bankConnection.create({
        data: {
          bankAccountId: dto.bankAccountId,
          providerCode: this.aaProvider.providerCode,
          consentHandle: handle.consentHandle,
          consentStatus: 'PENDING_CONSENT',
          liveMode: handle.liveMode,
        },
      });

      await this.auditService.record(tx, {
        actorId,
        actorType: 'OWNER',
        action: 'BANK_CONNECTION_CREATED',
        entityType: 'bank_connection',
        entityId: created.id,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
        metadata: {
          providerCode: created.providerCode,
          liveMode: created.liveMode,
        },
      });

      return this.mapConnection(created);
    });
  }

  async activateConsent(
    connectionId: string,
    actorId: string,
    meta: RequestMetadata,
  ): Promise<BankConnectionDto> {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.bankConnection.findUnique({ where: { id: connectionId } });
      if (!existing) {
        throw new NotFoundException({
          code: 'BANK_CONNECTION_NOT_FOUND',
          message: 'Bank connection not found',
        });
      }
      if (existing.consentStatus === 'REVOKED') {
        throw new ConflictException({
          code: 'CONSENT_REVOKED',
          message: 'Revoked consent cannot be reactivated; create a new connection request',
        });
      }

      const updated = await tx.bankConnection.update({
        where: { id: connectionId },
        data: { consentStatus: 'ACTIVE', lastErrorMessage: null },
      });

      await this.auditService.record(tx, {
        actorId,
        actorType: 'OWNER',
        action: 'BANK_CONSENT_ACTIVATED',
        entityType: 'bank_connection',
        entityId: connectionId,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
      });

      return this.mapConnection(updated);
    });
  }

  async revokeConsent(
    connectionId: string,
    actorId: string,
    meta: RequestMetadata,
  ): Promise<BankConnectionDto> {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.bankConnection.findUnique({ where: { id: connectionId } });
      if (!existing) {
        throw new NotFoundException({
          code: 'BANK_CONNECTION_NOT_FOUND',
          message: 'Bank connection not found',
        });
      }

      const updated = await tx.bankConnection.update({
        where: { id: connectionId },
        data: { consentStatus: 'REVOKED' },
      });

      await this.auditService.record(tx, {
        actorId,
        actorType: 'OWNER',
        action: 'BANK_CONSENT_REVOKED',
        entityType: 'bank_connection',
        entityId: connectionId,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
      });

      return this.mapConnection(updated);
    });
  }

  async syncConnection(
    connectionId: string,
    actorId: string,
    meta: RequestMetadata,
  ): Promise<BankSyncResultDto> {
    const conn = await this.prisma.bankConnection.findUnique({
      where: { id: connectionId },
      include: { bankAccount: true },
    });
    if (!conn) {
      throw new NotFoundException({
        code: 'BANK_CONNECTION_NOT_FOUND',
        message: 'Bank connection not found',
      });
    }
    if (conn.consentStatus !== 'ACTIVE') {
      throw new ConflictException({
        code: 'CONSENT_NOT_ACTIVE',
        message: `Bank sync requires ACTIVE consent (current: ${conn.consentStatus})`,
      });
    }

    const fetched = await this.aaProvider.fetchTransactions({
      consentHandle: conn.consentHandle,
      bankName: conn.bankAccount.bankName,
      maskedAccountNumber: conn.bankAccount.maskedAccountNumber,
    });

    return this.prisma.$transaction(async (tx) => {
      const { importedCount, duplicateCount } = await this.ingestParsedRows(
        tx,
        conn.bankAccountId,
        null,
        fetched.transactions.map((row) => ({
          sourceRowNumber: null,
          transactionDate: row.transactionDate,
          description: row.description,
          referenceNo: row.referenceNo,
          direction: row.direction,
          amount: row.amount,
          providerTxId: row.providerTxId,
        })),
      );

      const syncRun = await tx.bankSyncRun.create({
        data: {
          connectionId,
          status: 'SUCCEEDED',
          fetchedCount: fetched.transactions.length,
          importedCount,
          duplicateCount,
          completedAt: new Date(),
        },
      });

      await tx.bankConnection.update({
        where: { id: connectionId },
        data: {
          lastSyncedAt: new Date(),
          lastSyncStatus: 'SUCCEEDED',
          liveMode: fetched.liveMode,
          lastErrorMessage: null,
        },
      });

      await this.auditService.record(tx, {
        actorId,
        actorType: 'OWNER',
        action: 'BANK_CONNECTION_SYNCED',
        entityType: 'bank_connection',
        entityId: connectionId,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
        metadata: {
          syncRunId: syncRun.id,
          liveMode: fetched.liveMode,
          fetchedCount: fetched.transactions.length,
          importedCount,
          duplicateCount,
        },
      });

      return {
        connectionId,
        syncRunId: syncRun.id,
        liveMode: fetched.liveMode,
        status: syncRun.status,
        fetchedCount: fetched.transactions.length,
        importedCount,
        duplicateCount,
        message: fetched.liveMode
          ? 'Live bank feed synced'
          : 'Sandbox read-only Account Aggregator sync completed (live AA credentials not configured)',
      };
    });
  }

  private async ingestParsedRows(
    tx: Prisma.TransactionClient,
    bankAccountId: string,
    importId: string | null,
    rows: Array<{
      sourceRowNumber: number | null;
      transactionDate: string;
      description: string;
      referenceNo: string | null;
      direction: BankTxDirection;
      amount: string;
      providerTxId: string | null;
    }>,
  ): Promise<{ importedCount: number; duplicateCount: number }> {
    const fingerprints = rows.map((row) => computeBankDedupeFingerprint(bankAccountId, row));
    const providerIds = rows
      .map((row) => row.providerTxId)
      .filter((id): id is string => Boolean(id));

    const existingRows = await tx.bankTransaction.findMany({
      where: {
        bankAccountId,
        OR: [
          { dedupeFingerprint: { in: fingerprints.length > 0 ? fingerprints : ['__none__'] } },
          ...(providerIds.length > 0 ? [{ providerTxId: { in: providerIds } }] : []),
        ],
      },
      select: { dedupeFingerprint: true, providerTxId: true },
    });

    const existingFingerprints = new Set(existingRows.map((r) => r.dedupeFingerprint));
    const existingProviderIds = new Set(
      existingRows.map((r) => r.providerTxId).filter((id): id is string => Boolean(id)),
    );

    const candidatePayments = await tx.payment.findMany({
      where: {
        linkedBankTransactionId: null,
        verificationStatus: { in: ['VERIFIED', 'PENDING_CLEARING'] },
      },
      include: { party: true },
    });

    const candidateExpenses = await tx.expense.findMany({
      where: {
        linkedBankTransactionId: null,
        status: 'POSTED',
      },
      include: { category: true },
    });

    let importedCount = 0;
    let duplicateCount = 0;

    for (const row of rows) {
      const fp = computeBankDedupeFingerprint(bankAccountId, row);
      const isDuplicate =
        existingFingerprints.has(fp) ||
        (row.providerTxId !== null && existingProviderIds.has(row.providerTxId));

      if (isDuplicate) {
        duplicateCount += 1;
        continue;
      }

      existingFingerprints.add(fp);
      if (row.providerTxId) existingProviderIds.add(row.providerTxId);

      const createdTx = await tx.bankTransaction.create({
        data: {
          bankAccountId,
          importId,
          sourceRowNumber: row.sourceRowNumber,
          transactionDate: parseDateOnly(row.transactionDate),
          description: row.description,
          referenceNo: row.referenceNo,
          direction: row.direction,
          amount: row.amount,
          providerTxId: row.providerTxId,
          dedupeFingerprint: fp,
          importState: 'IMPORTED',
        },
      });

      const suggestions = this.buildAdvisorySuggestions(row, candidatePayments, candidateExpenses);

      if (suggestions.length > 0) {
        await tx.bankMatch.createMany({
          data: suggestions.map((s) => ({
            bankTransactionId: createdTx.id,
            targetType: s.targetType,
            targetId: s.targetId,
            confidenceScore: s.confidenceScore,
            matchReasons: s.matchReasons,
            decision: 'SUGGESTED',
          })),
        });
        await tx.bankTransaction.update({
          where: { id: createdTx.id },
          data: { importState: 'MATCH_SUGGESTED' },
        });
      }

      importedCount += 1;
    }

    return { importedCount, duplicateCount };
  }

  private buildAdvisorySuggestions(
    row: {
      transactionDate: string;
      description: string;
      referenceNo: string | null;
      direction: BankTxDirection;
      amount: string;
    },
    payments: Array<{
      id: string;
      direction: 'INBOUND' | 'OUTBOUND';
      paymentDate: Date;
      amount: Prisma.Decimal;
      referenceNo: string | null;
      party: { name: string };
    }>,
    expenses: Array<{
      id: string;
      expenseDate: Date;
      amount: Prisma.Decimal;
      referenceNo: string | null;
      payeeName: string;
    }>,
  ): Array<{
    targetType: 'PAYMENT' | 'EXPENSE';
    targetId: string;
    confidenceScore: number;
    matchReasons: string[];
  }> {
    const suggestions: Array<{
      targetType: 'PAYMENT' | 'EXPENSE';
      targetId: string;
      confidenceScore: number;
      matchReasons: string[];
    }> = [];

    const txDate = parseDateOnly(row.transactionDate).getTime();
    const normDesc = row.description.toLowerCase();
    const normRef = row.referenceNo?.trim().toLowerCase() ?? '';
    const targetDirection = row.direction === 'CREDIT' ? 'INBOUND' : 'OUTBOUND';

    for (const p of payments) {
      if (p.direction !== targetDirection) continue;
      if (new Decimal(p.amount.toString()).toFixed(2) !== row.amount) continue;

      const dayDiff = Math.abs(txDate - p.paymentDate.getTime()) / (1000 * 60 * 60 * 24);
      if (dayDiff > 10) continue;

      let score = 60;
      const reasons: string[] = [`Exact amount INR ${row.amount}`];

      if (dayDiff <= 2) {
        score += 15;
        reasons.push('Date within 2 days');
      }

      const pRef = p.referenceNo?.trim().toLowerCase() ?? '';
      if (normRef && pRef && (pRef === normRef || normDesc.includes(pRef))) {
        score += 20;
        reasons.push(`Matching reference ${p.referenceNo}`);
      } else if (pRef && normDesc.includes(pRef)) {
        score += 15;
        reasons.push(`Reference ${p.referenceNo} mentioned in narration`);
      }

      const partyFirstToken = p.party.name.trim().toLowerCase().split(/\s+/)[0] ?? '';
      if (partyFirstToken.length >= 3 && normDesc.includes(partyFirstToken)) {
        score += 5;
        reasons.push(`Party name token "${partyFirstToken}" in narration`);
      }

      suggestions.push({
        targetType: 'PAYMENT',
        targetId: p.id,
        confidenceScore: Math.min(100, score),
        matchReasons: reasons,
      });
    }

    if (row.direction === 'DEBIT') {
      for (const e of expenses) {
        if (new Decimal(e.amount.toString()).toFixed(2) !== row.amount) continue;
        const dayDiff = Math.abs(txDate - e.expenseDate.getTime()) / (1000 * 60 * 60 * 24);
        if (dayDiff > 10) continue;

        let score = 60;
        const reasons: string[] = [`Exact expense amount INR ${row.amount}`];
        if (dayDiff <= 2) {
          score += 15;
          reasons.push('Date within 2 days');
        }
        const eRef = e.referenceNo?.trim().toLowerCase() ?? '';
        if (normRef && eRef && (eRef === normRef || normDesc.includes(eRef))) {
          score += 20;
          reasons.push(`Matching reference ${e.referenceNo}`);
        }
        const payeeToken = e.payeeName.trim().toLowerCase().split(/\s+/)[0] ?? '';
        if (payeeToken.length >= 3 && normDesc.includes(payeeToken)) {
          score += 5;
          reasons.push(`Payee "${payeeToken}" in narration`);
        }

        suggestions.push({
          targetType: 'EXPENSE',
          targetId: e.id,
          confidenceScore: Math.min(100, score),
          matchReasons: reasons,
        });
      }
    }

    return suggestions.sort((a, b) => b.confidenceScore - a.confidenceScore).slice(0, 3);
  }

  private async linkTargetRecord(
    tx: Prisma.TransactionClient,
    bankTxId: string,
    targetType: 'PAYMENT' | 'EXPENSE',
    targetId: string,
  ): Promise<void> {
    if (targetType === 'PAYMENT') {
      const payment = await tx.payment.findUnique({ where: { id: targetId } });
      if (!payment) {
        throw new NotFoundException({
          code: 'PAYMENT_NOT_FOUND',
          message: 'Matched payment not found',
        });
      }
      if (payment.linkedBankTransactionId && payment.linkedBankTransactionId !== bankTxId) {
        throw new ConflictException({
          code: 'PAYMENT_ALREADY_RECONCILED',
          message: 'Payment is already linked to another bank transaction',
        });
      }
      await tx.payment.update({
        where: { id: targetId },
        data: { linkedBankTransactionId: bankTxId },
      });
      return;
    }

    const expense = await tx.expense.findUnique({ where: { id: targetId } });
    if (!expense || expense.status !== 'POSTED') {
      throw new NotFoundException({
        code: 'EXPENSE_NOT_FOUND',
        message: 'Matched posted expense not found',
      });
    }
    if (expense.linkedBankTransactionId && expense.linkedBankTransactionId !== bankTxId) {
      throw new ConflictException({
        code: 'EXPENSE_ALREADY_RECONCILED',
        message: 'Expense is already linked to another bank transaction',
      });
    }
    await tx.expense.update({
      where: { id: targetId },
      data: { linkedBankTransactionId: bankTxId },
    });
  }

  private async assertBankAccountExists(id: string): Promise<BankAccount> {
    const account = await this.prisma.bankAccount.findUnique({ where: { id } });
    if (!account || !account.isActive) {
      throw new NotFoundException({
        code: 'BANK_ACCOUNT_NOT_FOUND',
        message: 'Bank account not found or inactive',
      });
    }
    return account;
  }

  private async lockBankTransaction(
    tx: Prisma.TransactionClient,
    id: string,
  ): Promise<BankTransaction> {
    const rows = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM bank_transactions WHERE id = ${id}::uuid FOR UPDATE
    `;
    if (rows.length === 0) {
      throw new NotFoundException({
        code: 'BANK_TX_NOT_FOUND',
        message: 'Bank transaction not found',
      });
    }
    return tx.bankTransaction.findUniqueOrThrow({ where: { id } });
  }

  private maskAccountNumber(raw: string): string {
    const cleaned = raw.trim().replace(/\s+/g, '');
    if (cleaned.length < 4) {
      throw new BadRequestException({
        code: 'INVALID_ACCOUNT_NUMBER',
        message: 'Masked account number must include at least the last 4 characters',
      });
    }
    if (/^\d{6,}$/.test(cleaned)) {
      return `${'X'.repeat(cleaned.length - 4)}${cleaned.slice(-4)}`;
    }
    return cleaned;
  }

  private mapAccount(row: BankAccount): BankAccountDto {
    return {
      id: row.id,
      accountLabel: row.accountLabel,
      bankName: row.bankName,
      maskedAccountNumber: row.maskedAccountNumber,
      ifscCode: row.ifscCode,
      accountType: row.accountType,
      isActive: row.isActive,
      createdAt: row.createdAt.toISOString(),
    };
  }

  private mapConnection(row: BankConnection): BankConnectionDto {
    return {
      id: row.id,
      bankAccountId: row.bankAccountId,
      providerCode: row.providerCode,
      consentStatus: row.consentStatus,
      liveMode: row.liveMode,
      lastSyncedAt: row.lastSyncedAt ? row.lastSyncedAt.toISOString() : null,
      lastSyncStatus: row.lastSyncStatus,
      lastErrorMessage: row.lastErrorMessage,
      createdAt: row.createdAt.toISOString(),
    };
  }

  private async mapTransaction(row: BankTxWithMatches): Promise<BankTransactionDto> {
    const paymentIds = row.matches.filter((m) => m.targetType === 'PAYMENT').map((m) => m.targetId);
    const expenseIds = row.matches.filter((m) => m.targetType === 'EXPENSE').map((m) => m.targetId);

    const payments =
      paymentIds.length > 0
        ? await this.prisma.payment.findMany({
            where: { id: { in: paymentIds } },
            include: { party: true },
          })
        : [];
    const expenses =
      expenseIds.length > 0
        ? await this.prisma.expense.findMany({
            where: { id: { in: expenseIds } },
            include: { category: true },
          })
        : [];

    const payMap = new Map(payments.map((p) => [p.id, p]));
    const expMap = new Map(expenses.map((e) => [e.id, e]));

    const matches: BankMatchSuggestionDto[] = row.matches.map((m) => {
      let targetSummary = m.targetId;
      if (m.targetType === 'PAYMENT') {
        const p = payMap.get(m.targetId);
        if (p) {
          targetSummary = `${p.party.name} • ${p.mode} INR ${new Decimal(p.amount.toString()).toFixed(2)} (${formatDateOnly(p.paymentDate)})`;
        }
      } else {
        const e = expMap.get(m.targetId);
        if (e) {
          targetSummary = `${e.payeeName} (${e.category.name}) • INR ${new Decimal(e.amount.toString()).toFixed(2)} (${formatDateOnly(e.expenseDate)})`;
        }
      }

      const reasons = Array.isArray(m.matchReasons)
        ? m.matchReasons.map((r) => (typeof r === 'string' ? r : JSON.stringify(r)))
        : [];

      return {
        id: m.id,
        bankTransactionId: m.bankTransactionId,
        targetType: m.targetType,
        targetId: m.targetId,
        targetSummary,
        confidenceScore: m.confidenceScore,
        matchReasons: reasons,
        decision: m.decision,
        decisionReason: m.decisionReason,
        decidedAt: m.decidedAt ? m.decidedAt.toISOString() : null,
      };
    });

    return {
      id: row.id,
      bankAccountId: row.bankAccountId,
      importId: row.importId,
      transactionDate: formatDateOnly(row.transactionDate),
      description: row.description,
      referenceNo: row.referenceNo,
      direction: row.direction,
      amount: new Decimal(row.amount.toString()).toFixed(2),
      importState: row.importState,
      providerTxId: row.providerTxId,
      linkedPaymentId: row.linkedPaymentId,
      linkedExpenseId: row.linkedExpenseId,
      matches,
      createdAt: row.createdAt.toISOString(),
    };
  }
}
