import { Controller, Get, Query, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { type DashboardReportDto, PERMISSIONS } from '@jute/contracts';
import type { Response } from 'express';
import { RequirePermissions } from '../../common/auth/auth.decorators';
import { DateRangeQueryDto, ExportReportQueryDto } from './dto/reports.dto';
import {
  type OutstandingDocumentItemDto,
  ReportsService,
  type ReportTrendPointDto,
} from './reports.service';

@ApiTags('Reports')
@ApiCookieAuth()
@ApiBearerAuth()
@Controller('reports')
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  @Get('dashboard')
  @RequirePermissions(PERMISSIONS.REPORTS_READ)
  @ApiOperation({ summary: 'Get reconciled financial dashboard summary (without invented profit)' })
  async getDashboard(@Query() query: DateRangeQueryDto): Promise<DashboardReportDto> {
    return this.reportsService.getDashboard(query.fromDate, query.toDate);
  }

  @Get('trends')
  @RequirePermissions(PERMISSIONS.REPORTS_READ)
  @ApiOperation({ summary: 'Get time-series financial trends across date range' })
  async getTrends(@Query() query: DateRangeQueryDto): Promise<ReportTrendPointDto[]> {
    return this.reportsService.getTrends(query.fromDate, query.toDate);
  }

  @Get('receivables')
  @RequirePermissions(PERMISSIONS.REPORTS_READ)
  @ApiOperation({ summary: 'List open sales receivables with overdue indicator' })
  async getReceivables(): Promise<OutstandingDocumentItemDto[]> {
    return this.reportsService.getReceivables();
  }

  @Get('payables')
  @RequirePermissions(PERMISSIONS.REPORTS_READ)
  @ApiOperation({ summary: 'List open purchase payables with overdue indicator' })
  async getPayables(): Promise<OutstandingDocumentItemDto[]> {
    return this.reportsService.getPayables();
  }

  @Get('export')
  @RequirePermissions(PERMISSIONS.REPORTS_READ)
  @ApiOperation({ summary: 'Export formula-safe CSV financial report' })
  async exportCsv(@Query() query: ExportReportQueryDto, @Res() res: Response): Promise<void> {
    const { filename, csv } = await this.reportsService.exportCsv(
      query.type,
      query.fromDate,
      query.toDate,
    );
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(csv);
  }
}
