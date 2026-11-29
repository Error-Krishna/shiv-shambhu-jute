import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { type PaginatedResponse, type PaymentDto, PERMISSIONS } from '@jute/contracts';
import { CurrentAuth, RequirePermissions } from '../../common/auth/auth.decorators';
import type { AuthenticatedPrincipal, RequestWithAuth } from '../../common/auth/auth.types';
import {
  AllocatePaymentDto,
  CreatePaymentDto,
  ListPaymentsQueryDto,
  PaymentActionReasonDto,
  RefundPaymentDto,
} from './dto/payments.dto';
import { PaymentsService } from './payments.service';

@ApiTags('Payments')
@ApiCookieAuth()
@ApiBearerAuth()
@Controller('payments')
export class PaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.PAYMENTS_READ)
  @ApiOperation({ summary: 'List supplier payments and customer receipts' })
  async list(@Query() query: ListPaymentsQueryDto): Promise<PaginatedResponse<PaymentDto>> {
    return this.paymentsService.list(query);
  }

  @Get(':id')
  @RequirePermissions(PERMISSIONS.PAYMENTS_READ)
  @ApiOperation({ summary: 'Get payment details with allocations' })
  async getById(@Param('id', new ParseUUIDPipe()) id: string): Promise<PaymentDto> {
    return this.paymentsService.getById(id);
  }

  @Post()
  @RequirePermissions(PERMISSIONS.PAYMENTS_WRITE)
  @ApiOperation({ summary: 'Record a supplier payment or customer receipt (idempotent)' })
  async create(
    @CurrentAuth() auth: AuthenticatedPrincipal,
    @Body() dto: CreatePaymentDto,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Req() req: RequestWithAuth,
  ): Promise<PaymentDto> {
    return this.paymentsService.create(dto, auth.accountId, idempotencyKey, {
      requestId: req.requestId,
      ipAddress: req.ip,
    });
  }

  @Post(':id/allocations')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PERMISSIONS.PAYMENTS_WRITE)
  @ApiOperation({ summary: 'Allocate remaining payment balance across posted invoices' })
  async allocate(
    @CurrentAuth() auth: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: AllocatePaymentDto,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Req() req: RequestWithAuth,
  ): Promise<PaymentDto> {
    return this.paymentsService.allocate(id, dto.allocations, auth.accountId, idempotencyKey, {
      requestId: req.requestId,
      ipAddress: req.ip,
    });
  }

  @Post(':id/clear')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PERMISSIONS.PAYMENTS_WRITE)
  @ApiOperation({ summary: 'Mark a pending cheque as cleared (VERIFIED)' })
  async clearCheque(
    @CurrentAuth() auth: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: RequestWithAuth,
  ): Promise<PaymentDto> {
    return this.paymentsService.clearCheque(id, auth.accountId, {
      requestId: req.requestId,
      ipAddress: req.ip,
    });
  }

  @Post(':id/bounce')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PERMISSIONS.PAYMENTS_WRITE)
  @ApiOperation({ summary: 'Mark a cheque as bounced and reverse allocations' })
  async bounceCheque(
    @CurrentAuth() auth: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: PaymentActionReasonDto,
    @Req() req: RequestWithAuth,
  ): Promise<PaymentDto> {
    return this.paymentsService.bounceCheque(id, dto.reason, auth.accountId, {
      requestId: req.requestId,
      ipAddress: req.ip,
    });
  }

  @Post(':id/reverse')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PERMISSIONS.PAYMENTS_WRITE)
  @ApiOperation({ summary: 'Reverse a verified payment and release invoice allocations' })
  async reversePayment(
    @CurrentAuth() auth: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: PaymentActionReasonDto,
    @Req() req: RequestWithAuth,
  ): Promise<PaymentDto> {
    return this.paymentsService.reversePayment(id, dto.reason, auth.accountId, {
      requestId: req.requestId,
      ipAddress: req.ip,
    });
  }

  @Post(':id/refund')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PERMISSIONS.PAYMENTS_WRITE)
  @ApiOperation({ summary: 'Record a refund of unallocated advance/credit balance' })
  async refundUnallocated(
    @CurrentAuth() auth: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: RefundPaymentDto,
    @Req() req: RequestWithAuth,
  ): Promise<PaymentDto> {
    return this.paymentsService.refundUnallocated(id, dto.amount, dto.reason, auth.accountId, {
      requestId: req.requestId,
      ipAddress: req.ip,
    });
  }
}
