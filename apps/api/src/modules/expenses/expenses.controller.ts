import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  type ExpenseCategoryDto,
  type ExpenseDto,
  type PaginatedResponse,
  PERMISSIONS,
} from '@jute/contracts';
import type { Response } from 'express';
import { CurrentAuth, RequirePermissions } from '../../common/auth/auth.decorators';
import type { AuthenticatedPrincipal, RequestWithAuth } from '../../common/auth/auth.types';
import type { UploadedBinaryFile } from '../../common/storage/private-storage.helper';
import {
  CancelExpenseDto,
  CreateExpenseCategoryDto,
  CreateExpenseDto,
  ListExpensesQueryDto,
  RecordExpensePaymentDto,
  UpdateExpenseCategoryDto,
  UpdateExpenseDto,
} from './dto/expenses.dto';
import { ExpensesService } from './expenses.service';

@ApiTags('Expenses')
@ApiCookieAuth()
@ApiBearerAuth()
@Controller('expenses')
export class ExpensesController {
  constructor(private readonly expensesService: ExpensesService) {}

  @Get('categories')
  @RequirePermissions(PERMISSIONS.EXPENSES_READ)
  @ApiOperation({ summary: 'List expense categories' })
  async listCategories(
    @Query('includeInactive') includeInactive?: string,
  ): Promise<ExpenseCategoryDto[]> {
    return this.expensesService.listCategories(includeInactive === 'true');
  }

  @Post('categories')
  @RequirePermissions(PERMISSIONS.EXPENSES_WRITE)
  @ApiOperation({ summary: 'Create an expense category' })
  async createCategory(
    @CurrentAuth() auth: AuthenticatedPrincipal,
    @Body() dto: CreateExpenseCategoryDto,
    @Req() req: RequestWithAuth,
  ): Promise<ExpenseCategoryDto> {
    return this.expensesService.createCategory(dto, auth.accountId, {
      requestId: req.requestId,
      ipAddress: req.ip,
    });
  }

  @Patch('categories/:id')
  @RequirePermissions(PERMISSIONS.EXPENSES_WRITE)
  @ApiOperation({ summary: 'Update or deactivate an expense category' })
  async updateCategory(
    @CurrentAuth() auth: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateExpenseCategoryDto,
    @Req() req: RequestWithAuth,
  ): Promise<ExpenseCategoryDto> {
    return this.expensesService.updateCategory(id, dto, auth.accountId, {
      requestId: req.requestId,
      ipAddress: req.ip,
    });
  }

  @Get()
  @RequirePermissions(PERMISSIONS.EXPENSES_READ)
  @ApiOperation({ summary: 'List expenses with derived payment status and filters' })
  async list(@Query() query: ListExpensesQueryDto): Promise<PaginatedResponse<ExpenseDto>> {
    return this.expensesService.list(query);
  }

  @Get(':id')
  @RequirePermissions(PERMISSIONS.EXPENSES_READ)
  @ApiOperation({ summary: 'Get expense by ID' })
  async getById(@Param('id', new ParseUUIDPipe()) id: string): Promise<ExpenseDto> {
    return this.expensesService.getById(id);
  }

  @Post()
  @RequirePermissions(PERMISSIONS.EXPENSES_WRITE)
  @ApiOperation({ summary: 'Create a DRAFT expense' })
  async createDraft(
    @CurrentAuth() auth: AuthenticatedPrincipal,
    @Body() dto: CreateExpenseDto,
    @Req() req: RequestWithAuth,
  ): Promise<ExpenseDto> {
    return this.expensesService.createDraft(dto, auth.accountId, {
      requestId: req.requestId,
      ipAddress: req.ip,
    });
  }

  @Patch(':id')
  @RequirePermissions(PERMISSIONS.EXPENSES_WRITE)
  @ApiOperation({ summary: 'Update a DRAFT expense only' })
  async updateDraft(
    @CurrentAuth() auth: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateExpenseDto,
    @Req() req: RequestWithAuth,
  ): Promise<ExpenseDto> {
    return this.expensesService.updateDraft(id, dto, auth.accountId, {
      requestId: req.requestId,
      ipAddress: req.ip,
    });
  }

  @Post(':id/post')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PERMISSIONS.EXPENSES_WRITE)
  @ApiOperation({ summary: 'Post a DRAFT expense' })
  async post(
    @CurrentAuth() auth: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Req() req: RequestWithAuth,
  ): Promise<ExpenseDto> {
    return this.expensesService.post(
      id,
      auth.accountId,
      { requestId: req.requestId, ipAddress: req.ip },
      idempotencyKey,
    );
  }

  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PERMISSIONS.EXPENSES_WRITE)
  @ApiOperation({ summary: 'Cancel an unpaid expense with reason' })
  async cancel(
    @CurrentAuth() auth: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: CancelExpenseDto,
    @Req() req: RequestWithAuth,
  ): Promise<ExpenseDto> {
    return this.expensesService.cancel(id, dto.reason, auth.accountId, {
      requestId: req.requestId,
      ipAddress: req.ip,
    });
  }

  @Post(':id/payments')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PERMISSIONS.EXPENSES_WRITE)
  @ApiOperation({ summary: 'Record partial or full payment against a posted expense' })
  async recordPayment(
    @CurrentAuth() auth: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: RecordExpensePaymentDto,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Req() req: RequestWithAuth,
  ): Promise<ExpenseDto> {
    return this.expensesService.recordPayment(
      id,
      dto,
      auth.accountId,
      { requestId: req.requestId, ipAddress: req.ip },
      idempotencyKey,
    );
  }

  @Post(':id/attachment')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PERMISSIONS.EXPENSES_WRITE)
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Upload private receipt attachment (PDF/PNG/JPEG, max 5MB)' })
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 5 * 1024 * 1024 },
    }),
  )
  async uploadAttachment(
    @CurrentAuth() auth: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string,
    @UploadedFile() file: UploadedBinaryFile | undefined,
    @Req() req: RequestWithAuth,
  ): Promise<ExpenseDto> {
    if (!file) {
      throw new BadRequestException({
        code: 'MISSING_FILE',
        message: 'Receipt file field "file" is required',
      });
    }
    return this.expensesService.uploadAttachment(id, file, auth.accountId, {
      requestId: req.requestId,
      ipAddress: req.ip,
    });
  }

  @Get(':id/attachment')
  @RequirePermissions(PERMISSIONS.EXPENSES_READ)
  @ApiOperation({ summary: 'Download private receipt attachment for an expense' })
  async downloadAttachment(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Res() res: Response,
  ): Promise<void> {
    const file = await this.expensesService.getAttachment(id);
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', `attachment; filename="${file.filename}"`);
    res.send(file.buffer);
  }
}
