import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  type BankAccountDto,
  type BankConnectionDto,
  type BankStatementPreviewDto,
  type BankTransactionDto,
  type PaginatedResponse,
  PERMISSIONS,
} from '@jute/contracts';
import { CurrentAuth, RequirePermissions } from '../../common/auth/auth.decorators';
import type { AuthenticatedPrincipal, RequestWithAuth } from '../../common/auth/auth.types';
import type { UploadedBinaryFile } from '../../common/storage/private-storage.helper';
import {
  type BankImportCommitResultDto,
  BankReconciliationService,
  type BankSyncResultDto,
} from './bank-reconciliation.service';
import {
  ConfirmBankMatchDto,
  CreateBankAccountDto,
  CreateBankConnectionDto,
  ListBankTransactionsQueryDto,
  ManualMatchBankTxDto,
  MarkNonBusinessDto,
  RejectBankMatchDto,
} from './dto/bank-reconciliation.dto';

@ApiTags('Bank Reconciliation')
@ApiCookieAuth()
@ApiBearerAuth()
@Controller('bank')
export class BankReconciliationController {
  constructor(private readonly bankService: BankReconciliationService) {}

  @Get('accounts')
  @RequirePermissions(PERMISSIONS.BANK_READ)
  @ApiOperation({ summary: 'List registered masked bank accounts' })
  async listAccounts(): Promise<BankAccountDto[]> {
    return this.bankService.listAccounts();
  }

  @Post('accounts')
  @RequirePermissions(PERMISSIONS.BANK_WRITE)
  @ApiOperation({ summary: 'Register a bank account with masked account number' })
  async createAccount(
    @CurrentAuth() auth: AuthenticatedPrincipal,
    @Body() dto: CreateBankAccountDto,
    @Req() req: RequestWithAuth,
  ): Promise<BankAccountDto> {
    return this.bankService.createAccount(dto, auth.accountId, {
      requestId: req.requestId,
      ipAddress: req.ip,
    });
  }

  @Post('accounts/:id/import/preview')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PERMISSIONS.BANK_WRITE)
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Parse & preview CSV/XLSX bank statement without writing records' })
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 5 * 1024 * 1024 },
    }),
  )
  async previewImport(
    @Param('id', new ParseUUIDPipe()) bankAccountId: string,
    @UploadedFile() file: UploadedBinaryFile | undefined,
  ): Promise<BankStatementPreviewDto> {
    if (!file) {
      throw new BadRequestException({
        code: 'MISSING_FILE',
        message: 'Statement file field "file" is required',
      });
    }
    return this.bankService.previewImport(bankAccountId, file);
  }

  @Post('accounts/:id/import/commit')
  @RequirePermissions(PERMISSIONS.BANK_WRITE)
  @ApiConsumes('multipart/form-data')
  @ApiOperation({
    summary: 'Commit deduplicated bank statement import and compute advisory suggestions',
  })
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 5 * 1024 * 1024 },
    }),
  )
  async commitImport(
    @CurrentAuth() auth: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) bankAccountId: string,
    @UploadedFile() file: UploadedBinaryFile | undefined,
    @Req() req: RequestWithAuth,
  ): Promise<BankImportCommitResultDto> {
    if (!file) {
      throw new BadRequestException({
        code: 'MISSING_FILE',
        message: 'Statement file field "file" is required',
      });
    }
    return this.bankService.commitImport(bankAccountId, file, auth.accountId, {
      requestId: req.requestId,
      ipAddress: req.ip,
    });
  }

  @Get('transactions')
  @RequirePermissions(PERMISSIONS.BANK_READ)
  @ApiOperation({ summary: 'List imported bank transactions and advisory match suggestions' })
  async listTransactions(
    @Query() query: ListBankTransactionsQueryDto,
  ): Promise<PaginatedResponse<BankTransactionDto>> {
    return this.bankService.listTransactions(query);
  }

  @Post('transactions/:id/confirm')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PERMISSIONS.BANK_WRITE)
  @ApiOperation({ summary: 'Manually confirm an advisory bank match against a payment or expense' })
  async confirmMatch(
    @CurrentAuth() auth: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) txId: string,
    @Body() dto: ConfirmBankMatchDto,
    @Req() req: RequestWithAuth,
  ): Promise<BankTransactionDto> {
    return this.bankService.confirmMatch(txId, dto, auth.accountId, {
      requestId: req.requestId,
      ipAddress: req.ip,
    });
  }

  @Post('transactions/:id/manual-match')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PERMISSIONS.BANK_WRITE)
  @ApiOperation({ summary: 'Manually link a bank transaction to an existing payment or expense' })
  async manualMatch(
    @CurrentAuth() auth: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) txId: string,
    @Body() dto: ManualMatchBankTxDto,
    @Req() req: RequestWithAuth,
  ): Promise<BankTransactionDto> {
    return this.bankService.manualMatch(txId, dto, auth.accountId, {
      requestId: req.requestId,
      ipAddress: req.ip,
    });
  }

  @Post('transactions/:id/reject')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PERMISSIONS.BANK_WRITE)
  @ApiOperation({
    summary: 'Reject an advisory match suggestion without altering financial ledgers',
  })
  async rejectMatch(
    @CurrentAuth() auth: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) txId: string,
    @Body() dto: RejectBankMatchDto,
    @Req() req: RequestWithAuth,
  ): Promise<BankTransactionDto> {
    return this.bankService.rejectMatch(txId, dto, auth.accountId, {
      requestId: req.requestId,
      ipAddress: req.ip,
    });
  }

  @Post('transactions/:id/mark-non-business')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PERMISSIONS.BANK_WRITE)
  @ApiOperation({ summary: 'Mark an imported bank transaction as non-business/ignored' })
  async markNonBusiness(
    @CurrentAuth() auth: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) txId: string,
    @Body() dto: MarkNonBusinessDto,
    @Req() req: RequestWithAuth,
  ): Promise<BankTransactionDto> {
    return this.bankService.markNonBusiness(txId, dto, auth.accountId, {
      requestId: req.requestId,
      ipAddress: req.ip,
    });
  }

  @Get('connections')
  @RequirePermissions(PERMISSIONS.BANK_READ)
  @ApiOperation({ summary: 'List read-only bank provider connections' })
  async listConnections(): Promise<BankConnectionDto[]> {
    return this.bankService.listConnections();
  }

  @Post('connections')
  @RequirePermissions(PERMISSIONS.BANK_WRITE)
  @ApiOperation({
    summary: 'Create a read-only consent connection (never stores passwords/PINs/OTPs)',
  })
  async createConnection(
    @CurrentAuth() auth: AuthenticatedPrincipal,
    @Body() dto: CreateBankConnectionDto,
    @Req() req: RequestWithAuth,
  ): Promise<BankConnectionDto> {
    return this.bankService.createConnection(dto, auth.accountId, {
      requestId: req.requestId,
      ipAddress: req.ip,
    });
  }

  @Post('connections/:id/activate-consent')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PERMISSIONS.BANK_WRITE)
  @ApiOperation({ summary: 'Activate consent handle in sandbox or after AA callback' })
  async activateConsent(
    @CurrentAuth() auth: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) connectionId: string,
    @Req() req: RequestWithAuth,
  ): Promise<BankConnectionDto> {
    return this.bankService.activateConsent(connectionId, auth.accountId, {
      requestId: req.requestId,
      ipAddress: req.ip,
    });
  }

  @Post('connections/:id/revoke-consent')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PERMISSIONS.BANK_WRITE)
  @ApiOperation({ summary: 'Revoke bank read-only consent' })
  async revokeConsent(
    @CurrentAuth() auth: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) connectionId: string,
    @Req() req: RequestWithAuth,
  ): Promise<BankConnectionDto> {
    return this.bankService.revokeConsent(connectionId, auth.accountId, {
      requestId: req.requestId,
      ipAddress: req.ip,
    });
  }

  @Post('connections/:id/sync')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PERMISSIONS.BANK_WRITE)
  @ApiOperation({
    summary: 'Fetch read-only bank transactions from provider into reconciliation queue',
  })
  async syncConnection(
    @CurrentAuth() auth: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) connectionId: string,
    @Req() req: RequestWithAuth,
  ): Promise<BankSyncResultDto> {
    return this.bankService.syncConnection(connectionId, auth.accountId, {
      requestId: req.requestId,
      ipAddress: req.ip,
    });
  }
}
