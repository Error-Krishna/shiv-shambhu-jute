import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { type AuditEventDto, PERMISSIONS, type PaginatedResponse } from '@jute/contracts';
import { RequirePermissions } from '../../common/auth/auth.decorators';
import { AuditService } from './audit.service';
import { ListAuditEventsQueryDto } from './dto/list-audit-events.query.dto';

@ApiTags('Audit')
@ApiCookieAuth()
@ApiBearerAuth()
@Controller('audit-events')
export class AuditController {
  constructor(private readonly auditService: AuditService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.AUDIT_READ)
  @ApiOperation({ summary: 'List paginated security and financial audit events' })
  async list(@Query() query: ListAuditEventsQueryDto): Promise<PaginatedResponse<AuditEventDto>> {
    return this.auditService.listEvents(query);
  }
}
