import {
  Body,
  Controller,
  Delete,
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
} from '@nestjs/common';
import { ApiBearerAuth, ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  type InvoiceTotalsPreviewDto,
  type PaginatedResponse,
  PERMISSIONS,
  type PurchaseDto,
} from '@jute/contracts';
import { CurrentAuth, RequirePermissions } from '../../common/auth/auth.decorators';
import type { AuthenticatedPrincipal, RequestWithAuth } from '../../common/auth/auth.types';
import {
  CancelDocumentDto,
  CreatePurchaseDto,
  ListPurchasesQueryDto,
  PreviewPurchaseDto,
  UpdatePurchaseDto,
} from './dto/purchases.dto';
import { PurchasesService } from './purchases.service';

@ApiTags('Purchases')
@ApiCookieAuth()
@ApiBearerAuth()
@Controller('purchases')
export class PurchasesController {
  constructor(private readonly purchasesService: PurchasesService) {}

  @Post('preview')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PERMISSIONS.PURCHASES_READ)
  @ApiOperation({ summary: 'Server-side preview calculation of purchase line items and taxes' })
  async preview(@Body() dto: PreviewPurchaseDto): Promise<InvoiceTotalsPreviewDto> {
    return this.purchasesService.preview(dto);
  }

  @Get()
  @RequirePermissions(PERMISSIONS.PURCHASES_READ)
  @ApiOperation({ summary: 'List purchases with derived payment status and filters' })
  async list(@Query() query: ListPurchasesQueryDto): Promise<PaginatedResponse<PurchaseDto>> {
    return this.purchasesService.list(query);
  }

  @Get(':id')
  @RequirePermissions(PERMISSIONS.PURCHASES_READ)
  @ApiOperation({ summary: 'Get purchase details by ID' })
  async getById(@Param('id', new ParseUUIDPipe()) id: string): Promise<PurchaseDto> {
    return this.purchasesService.getById(id);
  }

  @Post()
  @RequirePermissions(PERMISSIONS.PURCHASES_WRITE)
  @ApiOperation({ summary: 'Create a purchase draft' })
  async createDraft(
    @CurrentAuth() auth: AuthenticatedPrincipal,
    @Body() dto: CreatePurchaseDto,
    @Req() req: RequestWithAuth,
  ): Promise<PurchaseDto> {
    return this.purchasesService.createDraft(dto, auth.accountId, {
      requestId: req.requestId,
      ipAddress: req.ip,
    });
  }

  @Patch(':id')
  @RequirePermissions(PERMISSIONS.PURCHASES_WRITE)
  @ApiOperation({ summary: 'Update a DRAFT purchase (posted purchases cannot be edited)' })
  async updateDraft(
    @CurrentAuth() auth: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdatePurchaseDto,
    @Req() req: RequestWithAuth,
  ): Promise<PurchaseDto> {
    return this.purchasesService.updateDraft(id, dto, auth.accountId, {
      requestId: req.requestId,
      ipAddress: req.ip,
    });
  }

  @Delete(':id')
  @RequirePermissions(PERMISSIONS.PURCHASES_WRITE)
  @ApiOperation({ summary: 'Delete a DRAFT purchase only' })
  async deleteDraft(
    @CurrentAuth() auth: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: RequestWithAuth,
  ): Promise<{ ok: boolean }> {
    await this.purchasesService.deleteDraft(id, auth.accountId, {
      requestId: req.requestId,
      ipAddress: req.ip,
    });
    return { ok: true };
  }

  @Post(':id/post')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PERMISSIONS.PURCHASES_POST)
  @ApiOperation({ summary: 'Post a purchase draft (idempotent, locks document)' })
  async post(
    @CurrentAuth() auth: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Req() req: RequestWithAuth,
  ): Promise<PurchaseDto> {
    return this.purchasesService.post(id, auth.accountId, idempotencyKey, {
      requestId: req.requestId,
      ipAddress: req.ip,
    });
  }

  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PERMISSIONS.PURCHASES_POST)
  @ApiOperation({ summary: 'Cancel a posted purchase with mandatory audit reason' })
  async cancel(
    @CurrentAuth() auth: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: CancelDocumentDto,
    @Req() req: RequestWithAuth,
  ): Promise<PurchaseDto> {
    return this.purchasesService.cancel(id, dto.reason, auth.accountId, {
      requestId: req.requestId,
      ipAddress: req.ip,
    });
  }
}
