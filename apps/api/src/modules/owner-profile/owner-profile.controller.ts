import { Body, Controller, Get, Patch, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { type OwnerProfileDto, PERMISSIONS } from '@jute/contracts';
import { CurrentAuth, RequirePermissions } from '../../common/auth/auth.decorators';
import type { AuthenticatedPrincipal, RequestWithAuth } from '../../common/auth/auth.types';
import { UpdateOwnerProfileDto } from './dto/update-owner-profile.dto';
import { OwnerProfileService } from './owner-profile.service';

@ApiTags('Owner Profile')
@ApiCookieAuth()
@ApiBearerAuth()
@Controller('owner-profile')
export class OwnerProfileController {
  constructor(private readonly ownerProfileService: OwnerProfileService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.OWNER_PROFILE_READ)
  @ApiOperation({ summary: 'Get authenticated owner profile' })
  async getProfile(@CurrentAuth() auth: AuthenticatedPrincipal): Promise<OwnerProfileDto> {
    return this.ownerProfileService.getProfile(auth.accountId);
  }

  @Patch()
  @RequirePermissions(PERMISSIONS.OWNER_PROFILE_UPDATE)
  @ApiOperation({ summary: 'Update authenticated owner profile (audited)' })
  async updateProfile(
    @CurrentAuth() auth: AuthenticatedPrincipal,
    @Body() dto: UpdateOwnerProfileDto,
    @Req() req: RequestWithAuth,
  ): Promise<OwnerProfileDto> {
    return this.ownerProfileService.updateProfile(auth.accountId, dto, {
      requestId: req.requestId,
      ipAddress: req.ip,
    });
  }
}
