import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  DERIVED_PAYMENT_STATUSES,
  DOCUMENT_STATUSES,
  ENTRY_MODES,
  PRICING_MODES,
  SUPPLY_TYPES,
  type DerivedPaymentStatus,
  type DocumentStatus,
  type EntryMode,
  type PricingMode,
  type SupplyType,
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
  ValidateNested,
} from 'class-validator';
import { PurchaseLineDto } from '../../purchases/dto/purchases.dto';

export class PreviewSaleDto {
  @ApiPropertyOptional({ enum: PRICING_MODES })
  @IsOptional()
  @IsIn(PRICING_MODES)
  pricingMode?: PricingMode;

  @ApiProperty({ enum: SUPPLY_TYPES })
  @IsIn(SUPPLY_TYPES)
  supplyType!: SupplyType;

  @ApiPropertyOptional({ example: '0.00' })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  freightCharges?: string;

  @ApiPropertyOptional({ example: '0.00' })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  otherCharges?: string;

  @ApiPropertyOptional({ example: '0.00' })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  roundOff?: string;

  @ApiProperty({ type: [PurchaseLineDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => PurchaseLineDto)
  lines!: PurchaseLineDto[];
}

export class CreateSaleDto extends PreviewSaleDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  customerId!: string;

  @ApiPropertyOptional({ enum: ENTRY_MODES, default: 'APP_ENTRY' })
  @IsOptional()
  @IsIn(ENTRY_MODES)
  entryMode?: EntryMode;

  @ApiPropertyOptional({
    description: 'External bill-book invoice reference when entryMode=EXTERNAL_RECORD',
  })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  externalReference?: string;

  @ApiProperty({ example: '2026-11-29' })
  @IsDateString()
  invoiceDate!: string;

  @ApiPropertyOptional({ example: '2026-12-15' })
  @IsOptional()
  @IsDateString()
  dueDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;
}

export class UpdateSaleDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  customerId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  externalReference?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  invoiceDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  dueDate?: string | null;

  @ApiPropertyOptional({ enum: PRICING_MODES })
  @IsOptional()
  @IsIn(PRICING_MODES)
  pricingMode?: PricingMode;

  @ApiPropertyOptional({ enum: SUPPLY_TYPES })
  @IsOptional()
  @IsIn(SUPPLY_TYPES)
  supplyType?: SupplyType;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(20)
  freightCharges?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(20)
  otherCharges?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(20)
  roundOff?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string | null;

  @ApiPropertyOptional({ type: [PurchaseLineDto] })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => PurchaseLineDto)
  lines?: PurchaseLineDto[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  expectedVersion?: number;
}

export class ListSalesQueryDto {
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
  @IsIn(DOCUMENT_STATUSES)
  status?: DocumentStatus;

  @IsOptional()
  @IsIn(DERIVED_PAYMENT_STATUSES)
  paymentStatus?: DerivedPaymentStatus;

  @IsOptional()
  @IsUUID()
  customerId?: string;

  @IsOptional()
  @IsDateString()
  fromDate?: string;

  @IsOptional()
  @IsDateString()
  toDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  search?: string;
}
