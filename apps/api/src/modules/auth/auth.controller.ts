import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { ApiBearerAuth, ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { type AuthSessionSummaryDto, PERMISSIONS } from '@jute/contracts';
import type { Response } from 'express';
import { CurrentAuth, Public, RequirePermissions } from '../../common/auth/auth.decorators';
import type { AuthenticatedPrincipal, RequestWithAuth } from '../../common/auth/auth.types';
import { validateEnv } from '../../config/env.schema';
import { AuthService, type RequestMetadata } from './auth.service';
import {
  BootstrapOwnerDto,
  ChangePasswordDto,
  ConfirmPasswordResetDto,
  LoginDto,
  RequestPasswordResetDto,
} from './dto/auth.dto';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Get('status')
  @ApiOperation({ summary: 'Check if owner account has been provisioned' })
  async status() {
    return this.authService.getStatus();
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('bootstrap')
  @ApiOperation({ summary: 'One-time initial owner provisioning (requires OWNER_BOOTSTRAP_TOKEN)' })
  async bootstrap(
    @Body() dto: BootstrapOwnerDto,
    @Headers('x-bootstrap-token') bootstrapToken: string | undefined,
    @Req() req: RequestWithAuth,
  ) {
    return this.authService.bootstrapOwner(dto, bootstrapToken, this.extractMeta(req));
  }

  @Public()
  @Throttle({ default: { limit: 15, ttl: 60_000 } })
  @HttpCode(HttpStatus.OK)
  @Post('login')
  @ApiOperation({ summary: 'Authenticate owner and issue HttpOnly session cookie' })
  async login(
    @Body() dto: LoginDto,
    @Req() req: RequestWithAuth,
    @Res({ passthrough: true }) res: Response,
  ) {
    const env = validateEnv(process.env);
    const result = await this.authService.login(dto, this.extractMeta(req));

    res.cookie(env.SESSION_COOKIE_NAME, result.rawSessionToken, {
      httpOnly: true,
      sameSite: 'lax',
      secure: env.NODE_ENV === 'production' || env.NODE_ENV === 'staging',
      expires: result.expiresAt,
      path: '/',
    });

    return {
      profile: result.profile,
      expiresAt: result.expiresAt.toISOString(),
    };
  }

  @ApiCookieAuth()
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @Post('logout')
  @ApiOperation({ summary: 'Revoke current session and clear cookie' })
  async logout(
    @CurrentAuth() auth: AuthenticatedPrincipal,
    @Req() req: RequestWithAuth,
    @Res({ passthrough: true }) res: Response,
  ) {
    const env = validateEnv(process.env);
    await this.authService.logout(auth.sessionId, auth.accountId, this.extractMeta(req));
    res.clearCookie(env.SESSION_COOKIE_NAME, { path: '/' });
    return { ok: true };
  }

  @ApiCookieAuth()
  @ApiBearerAuth()
  @Get('me')
  @ApiOperation({ summary: 'Return current authenticated owner identity' })
  me(@CurrentAuth() auth: AuthenticatedPrincipal) {
    return {
      id: auth.accountId,
      email: auth.email,
      fullName: auth.fullName,
      businessName: auth.businessName,
      isOwner: auth.isOwner,
      permissions: auth.permissions,
    };
  }

  @ApiCookieAuth()
  @ApiBearerAuth()
  @Get('sessions')
  @ApiOperation({ summary: 'List active sessions for current owner' })
  async listSessions(
    @CurrentAuth() auth: AuthenticatedPrincipal,
  ): Promise<AuthSessionSummaryDto[]> {
    return this.authService.listSessions(auth.accountId, auth.sessionId);
  }

  @ApiCookieAuth()
  @ApiBearerAuth()
  @RequirePermissions(PERMISSIONS.SESSIONS_REVOKE)
  @Delete('sessions/:id')
  @ApiOperation({ summary: 'Revoke a specific session owned by the current account' })
  async revokeSession(
    @CurrentAuth() auth: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: RequestWithAuth,
  ) {
    await this.authService.revokeSession(auth.accountId, id, this.extractMeta(req));
    return { ok: true };
  }

  @ApiCookieAuth()
  @ApiBearerAuth()
  @RequirePermissions(PERMISSIONS.SESSIONS_REVOKE)
  @HttpCode(HttpStatus.OK)
  @Post('sessions/revoke-all')
  @ApiOperation({ summary: 'Revoke all active sessions for the current account' })
  async revokeAllSessions(
    @CurrentAuth() auth: AuthenticatedPrincipal,
    @Req() req: RequestWithAuth,
    @Res({ passthrough: true }) res: Response,
  ) {
    const env = validateEnv(process.env);
    await this.authService.revokeAllSessions(auth.accountId, this.extractMeta(req));
    res.clearCookie(env.SESSION_COOKIE_NAME, { path: '/' });
    return { ok: true };
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @HttpCode(HttpStatus.OK)
  @Post('password-reset/request')
  @ApiOperation({ summary: 'Request a single-use password reset token' })
  async requestPasswordReset(@Body() dto: RequestPasswordResetDto, @Req() req: RequestWithAuth) {
    await this.authService.requestPasswordReset(dto.email, this.extractMeta(req));
    return {
      message: 'If the account exists, password reset instructions have been issued.',
    };
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @HttpCode(HttpStatus.OK)
  @Post('password-reset/confirm')
  @ApiOperation({ summary: 'Confirm password reset and revoke all active sessions' })
  async confirmPasswordReset(@Body() dto: ConfirmPasswordResetDto, @Req() req: RequestWithAuth) {
    await this.authService.confirmPasswordReset(dto.token, dto.newPassword, this.extractMeta(req));
    return { ok: true };
  }

  @ApiCookieAuth()
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @Post('change-password')
  @ApiOperation({ summary: 'Change owner password and revoke other sessions' })
  async changePassword(
    @CurrentAuth() auth: AuthenticatedPrincipal,
    @Body() dto: ChangePasswordDto,
    @Req() req: RequestWithAuth,
  ) {
    await this.authService.changePassword(
      auth.accountId,
      auth.sessionId,
      dto.currentPassword,
      dto.newPassword,
      this.extractMeta(req),
    );
    return { ok: true };
  }

  private extractMeta(req: RequestWithAuth): RequestMetadata {
    const ua = req.headers['user-agent'];
    return {
      requestId: req.requestId,
      ipAddress: req.ip,
      userAgent: typeof ua === 'string' ? ua : undefined,
    };
  }
}
