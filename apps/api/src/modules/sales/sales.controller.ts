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
  Res,
} from '@nestjs/common';
import { ApiBearerAuth, ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  type InvoiceTotalsPreviewDto,
  type PaginatedResponse,
  PERMISSIONS,
  type SaleDto,
} from '@jute/contracts';
import type { Response } from 'express';
import { CurrentAuth, RequirePermissions } from '../../common/auth/auth.decorators';
import type { AuthenticatedPrincipal, RequestWithAuth } from '../../common/auth/auth.types';
import { CancelDocumentDto } from '../purchases/dto/purchases.dto';
import { CreateSaleDto, ListSalesQueryDto, PreviewSaleDto, UpdateSaleDto } from './dto/sales.dto';
import { SalesService } from './sales.service';

@ApiTags('Sales')
@ApiCookieAuth()
@ApiBearerAuth()
@Controller('sales')
export class SalesController {
  constructor(private readonly salesService: SalesService) {}

  @Post('preview')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PERMISSIONS.SALES_READ)
  @ApiOperation({ summary: 'Server-side preview calculation of sale line items and taxes' })
  async preview(@Body() dto: PreviewSaleDto): Promise<InvoiceTotalsPreviewDto> {
    return this.salesService.preview(dto);
  }

  @Get()
  @RequirePermissions(PERMISSIONS.SALES_READ)
  @ApiOperation({ summary: 'List sales with derived payment status and filters' })
  async list(@Query() query: ListSalesQueryDto): Promise<PaginatedResponse<SaleDto>> {
    return this.salesService.list(query);
  }

  @Get(':id')
  @RequirePermissions(PERMISSIONS.SALES_READ)
  @ApiOperation({ summary: 'Get sale details by ID' })
  async getById(@Param('id', new ParseUUIDPipe()) id: string): Promise<SaleDto> {
    return this.salesService.getById(id);
  }

  @Get(':id/pdf')
  @RequirePermissions(PERMISSIONS.SALES_READ)
  @ApiOperation({ summary: 'Download printable A4 PDF invoice for posted/cancelled sale' })
  async downloadPdf(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Res() res: Response,
  ): Promise<void> {
    const { filename, buffer } = await this.salesService.generatePdf(id);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(buffer);
  }

  @Post()
  @RequirePermissions(PERMISSIONS.SALES_WRITE)
  @ApiOperation({ summary: 'Create a sales invoice draft' })
  async createDraft(
    @CurrentAuth() auth: AuthenticatedPrincipal,
    @Body() dto: CreateSaleDto,
    @Req() req: RequestWithAuth,
  ): Promise<SaleDto> {
    return this.salesService.createDraft(dto, auth.accountId, {
      requestId: req.requestId,
      ipAddress: req.ip,
    });
  }

  @Patch(':id')
  @RequirePermissions(PERMISSIONS.SALES_WRITE)
  @ApiOperation({ summary: 'Update a DRAFT sale only' })
  async updateDraft(
    @CurrentAuth() auth: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateSaleDto,
    @Req() req: RequestWithAuth,
  ): Promise<SaleDto> {
    return this.salesService.updateDraft(id, dto, auth.accountId, {
      requestId: req.requestId,
      ipAddress: req.ip,
    });
  }

  @Delete(':id')
  @RequirePermissions(PERMISSIONS.SALES_WRITE)
  @ApiOperation({ summary: 'Delete a DRAFT sale only' })
  async deleteDraft(
    @CurrentAuth() auth: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: RequestWithAuth,
  ): Promise<{ ok: boolean }> {
    await this.salesService.deleteDraft(id, auth.accountId, {
      requestId: req.requestId,
      ipAddress: req.ip,
    });
    return { ok: true };
  }

  @Post(':id/post')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PERMISSIONS.SALES_POST)
  @ApiOperation({ summary: 'Post a sale draft and atomically assign sequential FY invoice number' })
  async post(
    @CurrentAuth() auth: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Req() req: RequestWithAuth,
  ): Promise<SaleDto> {
    return this.salesService.post(id, auth.accountId, idempotencyKey, {
      requestId: req.requestId,
      ipAddress: req.ip,
    });
  }

  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PERMISSIONS.SALES_POST)
  @ApiOperation({ summary: 'Cancel a posted sale preserving its issued invoice number' })
  async cancel(
    @CurrentAuth() auth: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: CancelDocumentDto,
    @Req() req: RequestWithAuth,
  ): Promise<SaleDto> {
    return this.salesService.cancel(id, dto.reason, auth.accountId, {
      requestId: req.requestId,
      ipAddress: req.ip,
    });
  }
}
