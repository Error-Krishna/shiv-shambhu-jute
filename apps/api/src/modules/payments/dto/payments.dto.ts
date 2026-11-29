import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  PAYMENT_DIRECTIONS,
  PAYMENT_MODES,
  PAYMENT_VERIFICATION_STATUSES,
  type PaymentDirection,
  type PaymentMode,
  type PaymentVerificationStatus,
} from '@jute/contracts';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

export class PaymentAllocationInputDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  purchaseId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  saleId?: string;

  @ApiProperty({ example: '500.00' })
  @IsString()
  @MaxLength(20)
  amount!: string;
}

export class CreatePaymentDto {
  @ApiProperty({ enum: PAYMENT_DIRECTIONS })
  @IsIn(PAYMENT_DIRECTIONS)
  direction!: PaymentDirection;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  partyId!: string;

  @ApiProperty({ example: '2026-11-29' })
  @IsDateString()
  paymentDate!: string;

  @ApiProperty({ example: '1000.00' })
  @IsString()
  @MaxLength(20)
  amount!: string;

  @ApiProperty({ enum: PAYMENT_MODES })
  @IsIn(PAYMENT_MODES)
  mode!: PaymentMode;

  @ApiPropertyOptional({ example: 'UTR12345678' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  referenceNo?: string;

  @ApiPropertyOptional({ example: 'HDFC Current A/c XXXX1234' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  accountLabel?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;

  @ApiPropertyOptional({ type: [PaymentAllocationInputDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PaymentAllocationInputDto)
  allocations?: PaymentAllocationInputDto[];
}

export class AllocatePaymentDto {
  @ApiProperty({ type: [PaymentAllocationInputDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => PaymentAllocationInputDto)
  allocations!: PaymentAllocationInputDto[];
}

export class PaymentActionReasonDto {
  @ApiProperty({ example: 'Cheque returned unpaid / payment reversed' })
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;
}

export class RefundPaymentDto {
  @ApiProperty({ example: '200.00' })
  @IsString()
  @MaxLength(20)
  amount!: string;

  @ApiProperty({ example: 'Refund excess customer advance' })
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;
}

export class ListPaymentsQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize: number = 25;

  @IsOptional()
  @IsIn(PAYMENT_DIRECTIONS)
  direction?: PaymentDirection;

  @IsOptional()
  @IsIn(PAYMENT_VERIFICATION_STATUSES)
  verificationStatus?: PaymentVerificationStatus;

  @IsOptional()
  @IsUUID()
  partyId?: string;

  @IsOptional()
  @IsDateString()
  fromDate?: string;

  @IsOptional()
  @IsDateString()
  toDate?: string;
}
