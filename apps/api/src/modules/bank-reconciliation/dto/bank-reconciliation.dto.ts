import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  BANK_IMPORT_STATES,
  BANK_TX_DIRECTIONS,
  type BankImportState,
  type BankTxDirection,
} from '@jute/contracts';
import { Type } from 'class-transformer';
import {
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

export class CreateBankAccountDto {
  @ApiProperty({ example: 'HDFC Current' })
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  accountLabel!: string;

  @ApiProperty({ example: 'HDFC Bank' })
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  bankName!: string;

  @ApiProperty({ example: 'XXXXXX4321' })
  @IsString()
  @MinLength(4)
  @MaxLength(32)
  maskedAccountNumber!: string;

  @ApiPropertyOptional({ example: 'HDFC0001234' })
  @IsOptional()
  @IsString()
  @MaxLength(16)
  ifscCode?: string;

  @ApiPropertyOptional({ example: 'CURRENT', default: 'CURRENT' })
  @IsOptional()
  @IsIn(['CURRENT', 'SAVINGS', 'OD_CC'])
  accountType?: string;
}

export class ConfirmBankMatchDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  matchId!: string;
}

export class ManualMatchBankTxDto {
  @ApiProperty({ enum: ['PAYMENT', 'EXPENSE'] })
  @IsIn(['PAYMENT', 'EXPENSE'])
  targetType!: 'PAYMENT' | 'EXPENSE';

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  targetId!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class RejectBankMatchDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  matchId!: string;

  @ApiProperty({ example: 'Narration does not belong to this invoice' })
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;
}

export class MarkNonBusinessDto {
  @ApiProperty({ example: 'Personal owner transfer' })
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;
}

export class CreateBankConnectionDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  bankAccountId!: string;

  @ApiProperty({ example: 'AA_SANDBOX' })
  @IsString()
  @IsIn(['AA_SANDBOX'])
  providerCode!: string;
}

export class ListBankTransactionsQueryDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  bankAccountId?: string;

  @ApiPropertyOptional({ enum: BANK_IMPORT_STATES })
  @IsOptional()
  @IsIn(BANK_IMPORT_STATES)
  importState?: BankImportState;

  @ApiPropertyOptional({ enum: BANK_TX_DIRECTIONS })
  @IsOptional()
  @IsIn(BANK_TX_DIRECTIONS)
  direction?: BankTxDirection;

  @ApiPropertyOptional()
  @IsOptional()
  @Matches(DATE_ONLY_REGEX)
  fromDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Matches(DATE_ONLY_REGEX)
  toDate?: string;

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
