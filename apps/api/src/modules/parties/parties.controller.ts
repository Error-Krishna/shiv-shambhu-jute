import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  type PaginatedResponse,
  type PartyDto,
  type PartyDuplicateMatchDto,
  PERMISSIONS,
} from '@jute/contracts';
import { CurrentAuth, RequirePermissions } from '../../common/auth/auth.decorators';
import type { AuthenticatedPrincipal, RequestWithAuth } from '../../common/auth/auth.types';
import {
  CreatePartyDto,
  FindDuplicatePartiesQueryDto,
  ListPartiesQueryDto,
  UpdatePartyDto,
} from './dto/parties.dto';
import { PartiesService } from './parties.service';

@ApiTags('Parties')
@ApiCookieAuth()
@ApiBearerAuth()
@Controller('parties')
export class PartiesController {
  constructor(private readonly partiesService: PartiesService) {}

  @Get('duplicates')
  @RequirePermissions(PERMISSIONS.PARTIES_READ)
  @ApiOperation({ summary: 'Check likely duplicate parties by normalized name, phone, or GSTIN' })
  async findDuplicates(
    @Query() query: FindDuplicatePartiesQueryDto,
  ): Promise<PartyDuplicateMatchDto[]> {
    return this.partiesService.findDuplicates(query);
  }

  @Get()
  @RequirePermissions(PERMISSIONS.PARTIES_READ)
  @ApiOperation({ summary: 'List and search suppliers/customers' })
  async list(@Query() query: ListPartiesQueryDto): Promise<PaginatedResponse<PartyDto>> {
    return this.partiesService.list(query);
  }

  @Get(':id')
  @RequirePermissions(PERMISSIONS.PARTIES_READ)
  @ApiOperation({ summary: 'Get party details by ID' })
  async getById(@Param('id', new ParseUUIDPipe()) id: string): Promise<PartyDto> {
    return this.partiesService.getById(id);
  }

  @Post()
  @RequirePermissions(PERMISSIONS.PARTIES_WRITE)
  @ApiOperation({ summary: 'Create a supplier, customer, or dual-role party' })
  async create(
    @CurrentAuth() auth: AuthenticatedPrincipal,
    @Body() dto: CreatePartyDto,
    @Req() req: RequestWithAuth,
  ): Promise<PartyDto> {
    return this.partiesService.create(dto, auth.accountId, {
      requestId: req.requestId,
      ipAddress: req.ip,
    });
  }

  @Patch(':id')
  @RequirePermissions(PERMISSIONS.PARTIES_WRITE)
  @ApiOperation({ summary: 'Update party details with optional optimistic concurrency check' })
  async update(
    @CurrentAuth() auth: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdatePartyDto,
    @Req() req: RequestWithAuth,
  ): Promise<PartyDto> {
    return this.partiesService.update(id, dto, auth.accountId, {
      requestId: req.requestId,
      ipAddress: req.ip,
    });
  }

  @Post(':id/archive')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PERMISSIONS.PARTIES_WRITE)
  @ApiOperation({ summary: 'Soft-archive a party without deleting financial history' })
  async archive(
    @CurrentAuth() auth: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: RequestWithAuth,
  ): Promise<PartyDto> {
    return this.partiesService.setActiveState(id, false, auth.accountId, {
      requestId: req.requestId,
      ipAddress: req.ip,
    });
  }

  @Post(':id/restore')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PERMISSIONS.PARTIES_WRITE)
  @ApiOperation({ summary: 'Restore an archived party' })
  async restore(
    @CurrentAuth() auth: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: RequestWithAuth,
  ): Promise<PartyDto> {
    return this.partiesService.setActiveState(id, true, auth.accountId, {
      requestId: req.requestId,
      ipAddress: req.ip,
    });
  }
}
