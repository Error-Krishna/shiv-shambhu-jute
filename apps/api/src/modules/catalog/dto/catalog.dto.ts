import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { CATALOG_ITEM_KINDS, type CatalogItemKind } from '@jute/contracts';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export class CreateUnitDto {
  @ApiProperty({ example: 'kg' })
  @IsString()
  @MinLength(1)
  @MaxLength(24)
  code!: string;

  @ApiProperty({ example: 'Kilogram' })
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  name!: string;
}

export class UpdateUnitDto {
  @ApiPropertyOptional({ example: 'Kilogram' })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class CreateCatalogItemDto {
  @ApiProperty({ enum: CATALOG_ITEM_KINDS })
  @IsIn(CATALOG_ITEM_KINDS)
  kind!: CatalogItemKind;

  @ApiProperty({ example: '50kg Hessian Jute Sack' })
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  name!: string;

  @ApiPropertyOptional({ example: 'JUTE-50KG' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  skuCode?: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  unitId!: string;

  @ApiPropertyOptional({ example: '63051040' })
  @IsOptional()
  @IsString()
  @MaxLength(16)
  hsnSacCode?: string;

  @ApiPropertyOptional({ example: '64.50', description: 'Decimal string (2 decimal places)' })
  @IsOptional()
  @IsString()
  @MaxLength(18)
  referenceRate?: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isPurchasable?: boolean;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isSalable?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;
}

export class UpdateCatalogItemDto {
  @ApiPropertyOptional({ enum: CATALOG_ITEM_KINDS })
  @IsOptional()
  @IsIn(CATALOG_ITEM_KINDS)
  kind?: CatalogItemKind;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(64)
  skuCode?: string | null;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  unitId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(16)
  hsnSacCode?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(18)
  referenceRate?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isPurchasable?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isSalable?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  expectedVersion?: number;
}

export class ListCatalogItemsQueryDto {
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
  @IsIn(CATALOG_ITEM_KINDS)
  kind?: CatalogItemKind;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  search?: string;

  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  includeInactive: boolean = false;
}
