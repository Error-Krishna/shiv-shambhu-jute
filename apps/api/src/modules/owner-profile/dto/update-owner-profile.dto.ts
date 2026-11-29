import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class UpdateOwnerProfileDto {
  @ApiPropertyOptional({ example: 'Shiv Shambhu Owner' })
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(150)
  fullName?: string;

  @ApiPropertyOptional({ example: 'Shiv Shambhu Jute Mills' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  businessName?: string;
}
