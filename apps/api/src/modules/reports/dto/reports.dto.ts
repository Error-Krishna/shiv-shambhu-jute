import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, Matches } from 'class-validator';

const DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export const REPORT_EXPORT_TYPES = [
  'sales',
  'purchases',
  'expenses',
  'payments',
  'receivables',
  'payables',
] as const;
export type ReportExportType = (typeof REPORT_EXPORT_TYPES)[number];

export class DateRangeQueryDto {
  @ApiPropertyOptional({ example: '2026-11-01' })
  @IsOptional()
  @Matches(DATE_ONLY_REGEX, { message: 'fromDate must be YYYY-MM-DD' })
  fromDate?: string;

  @ApiPropertyOptional({ example: '2026-11-30' })
  @IsOptional()
  @Matches(DATE_ONLY_REGEX, { message: 'toDate must be YYYY-MM-DD' })
  toDate?: string;
}

export class ExportReportQueryDto extends DateRangeQueryDto {
  @ApiPropertyOptional({ enum: REPORT_EXPORT_TYPES, default: 'sales' })
  @IsIn(REPORT_EXPORT_TYPES)
  type: ReportExportType = 'sales';
}
