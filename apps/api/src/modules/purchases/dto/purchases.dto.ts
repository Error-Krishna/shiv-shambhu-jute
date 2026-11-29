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
  MinLength,
  ValidateNested,
} from 'class-validator';

export class PurchaseLineDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  catalogItemId?: string;

  @ApiProperty({ example: 'Raw Jute Bales Grade A' })
  @IsString()
  @MinLength(1)
  @MaxLength(300)
  description!: string;

  @ApiPropertyOptional({ example: '53031010' })
  @IsOptional()
  @IsString()
  @MaxLength(16)
  hsnSacCode?: string;

  @ApiProperty({ example: 'kg' })
  @IsString()
  @MinLength(1)
  @MaxLength(24)
  unitCode!: string;

  @ApiProperty({ example: '100.0000' })
  @IsString()
  @MaxLength(24)
  quantity!: string;

  @ApiProperty({ example: '65.00' })
  @IsString()
  @MaxLength(20)
  unitRate!: string;

  @ApiPropertyOptional({ example: '0.00' })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  discountAmount?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  taxRateId?: string;

  @ApiPropertyOptional({ example: '5.00' })
  @IsOptional()
  @IsString()
  @MaxLength(8)
  taxRatePercent?: string;
}

export class PreviewPurchaseDto {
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

export class CreatePurchaseDto extends PreviewPurchaseDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  supplierId!: string;

  @ApiPropertyOptional({ enum: ENTRY_MODES, default: 'APP_ENTRY' })
  @IsOptional()
  @IsIn(ENTRY_MODES)
  entryMode?: EntryMode;

  @ApiProperty({ example: 'SUP-INV-2026-001' })
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  supplierInvoiceNo!: string;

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

export class UpdatePurchaseDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  supplierId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  supplierInvoiceNo?: string;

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

export class CancelDocumentDto {
  @ApiProperty({ example: 'Duplicate supplier invoice entry' })
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;
}

export class ListPurchasesQueryDto {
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
  supplierId?: string;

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
