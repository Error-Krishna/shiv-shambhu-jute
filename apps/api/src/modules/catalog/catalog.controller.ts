import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseBoolPipe,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  type CatalogItemDto,
  type PaginatedResponse,
  PERMISSIONS,
  type UnitDto,
} from '@jute/contracts';
import { CurrentAuth, RequirePermissions } from '../../common/auth/auth.decorators';
import type { AuthenticatedPrincipal, RequestWithAuth } from '../../common/auth/auth.types';
import { CatalogService } from './catalog.service';
import {
  CreateCatalogItemDto,
  CreateUnitDto,
  ListCatalogItemsQueryDto,
  UpdateCatalogItemDto,
  UpdateUnitDto,
} from './dto/catalog.dto';

@ApiTags('Catalog')
@ApiCookieAuth()
@ApiBearerAuth()
@Controller('catalog')
export class CatalogController {
  constructor(private readonly catalogService: CatalogService) {}

  @Get('units')
  @RequirePermissions(PERMISSIONS.CATALOG_READ)
  @ApiOperation({ summary: 'List measurement units' })
  async listUnits(
    @Query('includeInactive', new ParseBoolPipe({ optional: true })) includeInactive?: boolean,
  ): Promise<UnitDto[]> {
    return this.catalogService.listUnits(Boolean(includeInactive));
  }

  @Post('units')
  @RequirePermissions(PERMISSIONS.CATALOG_WRITE)
  @ApiOperation({ summary: 'Create a measurement unit' })
  async createUnit(
    @CurrentAuth() auth: AuthenticatedPrincipal,
    @Body() dto: CreateUnitDto,
    @Req() req: RequestWithAuth,
  ): Promise<UnitDto> {
    return this.catalogService.createUnit(dto, auth.accountId, {
      requestId: req.requestId,
      ipAddress: req.ip,
    });
  }

  @Patch('units/:id')
  @RequirePermissions(PERMISSIONS.CATALOG_WRITE)
  @ApiOperation({ summary: 'Update or deactivate a measurement unit' })
  async updateUnit(
    @CurrentAuth() auth: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateUnitDto,
    @Req() req: RequestWithAuth,
  ): Promise<UnitDto> {
    return this.catalogService.updateUnit(id, dto, auth.accountId, {
      requestId: req.requestId,
      ipAddress: req.ip,
    });
  }

  @Get('items')
  @RequirePermissions(PERMISSIONS.CATALOG_READ)
  @ApiOperation({ summary: 'List and search catalogue items/services (no inventory tracking)' })
  async listItems(
    @Query() query: ListCatalogItemsQueryDto,
  ): Promise<PaginatedResponse<CatalogItemDto>> {
    return this.catalogService.listItems(query);
  }

  @Get('items/:id')
  @RequirePermissions(PERMISSIONS.CATALOG_READ)
  @ApiOperation({ summary: 'Get catalogue item by ID' })
  async getItem(@Param('id', new ParseUUIDPipe()) id: string): Promise<CatalogItemDto> {
    return this.catalogService.getItemById(id);
  }

  @Post('items')
  @RequirePermissions(PERMISSIONS.CATALOG_WRITE)
  @ApiOperation({ summary: 'Create a catalogue material, finished good, or service' })
  async createItem(
    @CurrentAuth() auth: AuthenticatedPrincipal,
    @Body() dto: CreateCatalogItemDto,
    @Req() req: RequestWithAuth,
  ): Promise<CatalogItemDto> {
    return this.catalogService.createItem(dto, auth.accountId, {
      requestId: req.requestId,
      ipAddress: req.ip,
    });
  }

  @Patch('items/:id')
  @RequirePermissions(PERMISSIONS.CATALOG_WRITE)
  @ApiOperation({ summary: 'Update a catalogue item' })
  async updateItem(
    @CurrentAuth() auth: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateCatalogItemDto,
    @Req() req: RequestWithAuth,
  ): Promise<CatalogItemDto> {
    return this.catalogService.updateItem(id, dto, auth.accountId, {
      requestId: req.requestId,
      ipAddress: req.ip,
    });
  }

  @Post('items/:id/archive')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PERMISSIONS.CATALOG_WRITE)
  @ApiOperation({ summary: 'Soft-archive a catalogue item' })
  async archiveItem(
    @CurrentAuth() auth: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: RequestWithAuth,
  ): Promise<CatalogItemDto> {
    return this.catalogService.setItemActiveState(id, false, auth.accountId, {
      requestId: req.requestId,
      ipAddress: req.ip,
    });
  }

  @Post('items/:id/restore')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PERMISSIONS.CATALOG_WRITE)
  @ApiOperation({ summary: 'Restore an archived catalogue item' })
  async restoreItem(
    @CurrentAuth() auth: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: RequestWithAuth,
  ): Promise<CatalogItemDto> {
    return this.catalogService.setItemActiveState(id, true, auth.accountId, {
      requestId: req.requestId,
      ipAddress: req.ip,
    });
  }
}
