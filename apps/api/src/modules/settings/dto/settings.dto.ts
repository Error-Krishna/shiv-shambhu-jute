import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PRICING_MODES, type PricingMode } from '@jute/contracts';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export class UpdateBusinessSettingsDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  legalName?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  tradeName?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(15)
  gstin?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  registeredState?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  address?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(30)
  phone?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsEmail()
  @MaxLength(320)
  email?: string | null;

  @ApiPropertyOptional({ description: 'Optional PNG/JPEG data URL (<= 200KB)' })
  @IsOptional()
  @IsString()
  @MaxLength(280000)
  logoDataUrl?: string | null;

  @ApiPropertyOptional({ example: 'SSJ' })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(16)
  invoicePrefix?: string;

  @ApiPropertyOptional({ example: 4 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(12)
  financialYearStartMonth?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  invoiceTerms?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  bankDetailsText?: string | null;

  @ApiPropertyOptional({ enum: PRICING_MODES })
  @IsOptional()
  @IsIn(PRICING_MODES)
  defaultPricingMode?: PricingMode;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  gstConfigApproved?: boolean;
}

export class CreateTaxRateDto {
  @ApiProperty({ example: 'GST 5% (Jute Sacks)' })
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name!: string;

  @ApiPropertyOptional({ example: '6305' })
  @IsOptional()
  @IsString()
  @MaxLength(16)
  hsnSacCode?: string;

  @ApiProperty({ example: '5.00' })
  @IsString()
  @MaxLength(8)
  ratePercent!: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isApprovedByAccountant?: boolean;
}

export class UpdateTaxRateDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(16)
  hsnSacCode?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(8)
  ratePercent?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isApprovedByAccountant?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class ListTaxRatesQueryDto {
  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  includeInactive: boolean = false;
}
