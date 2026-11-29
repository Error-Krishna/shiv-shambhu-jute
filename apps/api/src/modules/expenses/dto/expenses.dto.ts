import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  DERIVED_PAYMENT_STATUSES,
  DOCUMENT_STATUSES,
  PAYMENT_MODES,
  type DerivedPaymentStatus,
  type DocumentStatus,
  type PaymentMode,
} from '@jute/contracts';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

const DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const DECIMAL_STRING_REGEX = /^\d+(\.\d{1,4})?$/;

export class CreateExpenseCategoryDto {
  @ApiProperty({ example: 'Electricity & Power' })
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name!: string;

  @ApiPropertyOptional({ example: 'Factory power and generator fuel' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;
}

export class UpdateExpenseCategoryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class CreateExpenseDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  categoryId!: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  partyId?: string;

  @ApiProperty({ example: 'WBSEDCL Power' })
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  payeeName!: string;

  @ApiProperty({ example: '2026-11-20' })
  @IsString()
  @Matches(DATE_ONLY_REGEX, { message: 'expenseDate must be YYYY-MM-DD' })
  expenseDate!: string;

  @ApiProperty({ example: 'November electricity bill' })
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  description!: string;

  @ApiProperty({ example: '2500.00' })
  @IsString()
  @Matches(DECIMAL_STRING_REGEX, { message: 'amount must be a valid decimal string' })
  amount!: string;

  @ApiProperty({ enum: PAYMENT_MODES })
  @IsIn(PAYMENT_MODES)
  paymentMode!: PaymentMode;

  @ApiPropertyOptional({ example: 'NEFT-88412' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  referenceNo?: string;

  @ApiPropertyOptional({ example: 'HDFC Current A/C' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  accountLabel?: string;
}

export class UpdateExpenseDto {
  @ApiProperty({ example: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  version!: number;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  categoryId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  partyId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  payeeName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Matches(DATE_ONLY_REGEX, { message: 'expenseDate must be YYYY-MM-DD' })
  expenseDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Matches(DECIMAL_STRING_REGEX, { message: 'amount must be a valid decimal string' })
  amount?: string;

  @ApiPropertyOptional({ enum: PAYMENT_MODES })
  @IsOptional()
  @IsIn(PAYMENT_MODES)
  paymentMode?: PaymentMode;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  referenceNo?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  accountLabel?: string | null;
}

export class RecordExpensePaymentDto {
  @ApiProperty({ example: '2026-11-22' })
  @IsString()
  @Matches(DATE_ONLY_REGEX, { message: 'paymentDate must be YYYY-MM-DD' })
  paymentDate!: string;

  @ApiProperty({ example: '1000.00' })
  @IsString()
  @Matches(DECIMAL_STRING_REGEX, { message: 'amount must be a valid decimal string' })
  amount!: string;

  @ApiProperty({ enum: PAYMENT_MODES })
  @IsIn(PAYMENT_MODES)
  mode!: PaymentMode;

  @ApiPropertyOptional({ example: 'UPI-EXP-1' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  referenceNo?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}

export class CancelExpenseDto {
  @ApiProperty({ example: 'Duplicate utility entry' })
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;
}

export class ListExpensesQueryDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  categoryId?: string;

  @ApiPropertyOptional({ enum: DOCUMENT_STATUSES })
  @IsOptional()
  @IsIn(DOCUMENT_STATUSES)
  status?: DocumentStatus;

  @ApiPropertyOptional({ enum: DERIVED_PAYMENT_STATUSES })
  @IsOptional()
  @IsIn(DERIVED_PAYMENT_STATUSES)
  paymentStatus?: DerivedPaymentStatus;

  @ApiPropertyOptional({ example: '2026-11-01' })
  @IsOptional()
  @Matches(DATE_ONLY_REGEX)
  fromDate?: string;

  @ApiPropertyOptional({ example: '2026-11-30' })
  @IsOptional()
  @Matches(DATE_ONLY_REGEX)
  toDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  search?: string;

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page = 1;

  @ApiPropertyOptional({ default: 25 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 25;
}
