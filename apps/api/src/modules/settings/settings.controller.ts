import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { type BusinessSettingsDto, PERMISSIONS, type TaxRateDto } from '@jute/contracts';
import { CurrentAuth, RequirePermissions } from '../../common/auth/auth.decorators';
import type { AuthenticatedPrincipal, RequestWithAuth } from '../../common/auth/auth.types';
import {
  CreateTaxRateDto,
  ListTaxRatesQueryDto,
  UpdateBusinessSettingsDto,
  UpdateTaxRateDto,
} from './dto/settings.dto';
import { SettingsService } from './settings.service';

@ApiTags('Settings')
@ApiCookieAuth()
@ApiBearerAuth()
@Controller('settings')
export class SettingsController {
  constructor(private readonly settingsService: SettingsService) {}

  @Get('business')
  @RequirePermissions(PERMISSIONS.SETTINGS_READ)
  @ApiOperation({ summary: 'Get configurable business, GST, and invoice numbering settings' })
  async getBusinessSettings(): Promise<BusinessSettingsDto> {
    return this.settingsService.getOrCreateBusinessSettings();
  }

  @Patch('business')
  @RequirePermissions(PERMISSIONS.SETTINGS_WRITE)
  @ApiOperation({ summary: 'Update business, GST, and invoice numbering settings' })
  async updateBusinessSettings(
    @CurrentAuth() auth: AuthenticatedPrincipal,
    @Body() dto: UpdateBusinessSettingsDto,
    @Req() req: RequestWithAuth,
  ): Promise<BusinessSettingsDto> {
    return this.settingsService.updateBusinessSettings(dto, auth.accountId, {
      requestId: req.requestId,
      ipAddress: req.ip,
    });
  }

  @Get('tax-rates')
  @RequirePermissions(PERMISSIONS.SETTINGS_READ)
  @ApiOperation({ summary: 'List configurable GST tax rates' })
  async listTaxRates(@Query() query: ListTaxRatesQueryDto): Promise<TaxRateDto[]> {
    return this.settingsService.listTaxRates(query.includeInactive);
  }

  @Post('tax-rates')
  @RequirePermissions(PERMISSIONS.SETTINGS_WRITE)
  @ApiOperation({ summary: 'Create a configurable GST tax rate entry' })
  async createTaxRate(
    @CurrentAuth() auth: AuthenticatedPrincipal,
    @Body() dto: CreateTaxRateDto,
    @Req() req: RequestWithAuth,
  ): Promise<TaxRateDto> {
    return this.settingsService.createTaxRate(dto, auth.accountId, {
      requestId: req.requestId,
      ipAddress: req.ip,
    });
  }

  @Patch('tax-rates/:id')
  @RequirePermissions(PERMISSIONS.SETTINGS_WRITE)
  @ApiOperation({ summary: 'Update a configurable GST tax rate entry' })
  async updateTaxRate(
    @CurrentAuth() auth: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateTaxRateDto,
    @Req() req: RequestWithAuth,
  ): Promise<TaxRateDto> {
    return this.settingsService.updateTaxRate(id, dto, auth.accountId, {
      requestId: req.requestId,
      ipAddress: req.ip,
    });
  }
}
