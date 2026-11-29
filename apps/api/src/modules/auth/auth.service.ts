import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import type { AuthSessionSummaryDto, OwnerProfileDto } from '@jute/contracts';
import type { OwnerAccount } from '@prisma/client';
import { validateEnv } from '../../config/env.schema';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import type { BootstrapOwnerDto, LoginDto } from './dto/auth.dto';
import { PASSWORD_RESET_NOTIFIER, type PasswordResetNotifier } from './password-reset.notifier';
import { PasswordService } from './password.service';

const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_MINUTES = 15;
const RESET_TOKEN_TTL_MINUTES = 15;

export interface RequestMetadata {
  requestId?: string;
  ipAddress?: string;
  userAgent?: string;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwordService: PasswordService,
    private readonly auditService: AuditService,
    @Inject(PASSWORD_RESET_NOTIFIER)
    private readonly resetNotifier: PasswordResetNotifier,
  ) {}

  async getStatus(): Promise<{ ownerProvisioned: boolean; bootstrapEndpointEnabled: boolean }> {
    const env = validateEnv(process.env);
    const ownerCount = await this.prisma.ownerAccount.count({ where: { isOwner: true } });
    return {
      ownerProvisioned: ownerCount > 0,
      bootstrapEndpointEnabled: Boolean(env.OWNER_BOOTSTRAP_TOKEN) && ownerCount === 0,
    };
  }

  async bootstrapOwner(
    dto: BootstrapOwnerDto,
    headerToken: string | undefined,
    meta: RequestMetadata,
  ): Promise<OwnerProfileDto> {
    const env = validateEnv(process.env);
    if (!env.OWNER_BOOTSTRAP_TOKEN) {
      throw new NotFoundException({
        code: 'BOOTSTRAP_DISABLED',
        message: 'Bootstrap endpoint is disabled.',
      });
    }

    if (
      !headerToken ||
      !this.passwordService.timingSafeEqualString(headerToken, env.OWNER_BOOTSTRAP_TOKEN)
    ) {
      await this.auditService.record(this.prisma, {
        actorType: 'ANONYMOUS',
        action: 'AUTH_BOOTSTRAP_REJECTED',
        entityType: 'OwnerAccount',
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
        reason: 'Invalid bootstrap token',
      });
      throw new ForbiddenException({
        code: 'INVALID_BOOTSTRAP_TOKEN',
        message: 'Invalid bootstrap token.',
      });
    }

    return this.provisionOwnerInternal(dto, meta);
  }

  async provisionOwnerInternal(
    dto: BootstrapOwnerDto,
    meta: RequestMetadata,
  ): Promise<OwnerProfileDto> {
    const normalizedEmail = dto.email.trim().toLowerCase();
    this.passwordService.validatePolicy(dto.password);
    const passwordHash = await this.passwordService.hash(dto.password);

    const existingCount = await this.prisma.ownerAccount.count({ where: { isOwner: true } });
    if (existingCount > 0) {
      throw new ConflictException({
        code: 'OWNER_ALREADY_PROVISIONED',
        message: 'An owner account is already provisioned.',
      });
    }

    const account = await this.prisma.$transaction(async (tx) => {
      const created = await tx.ownerAccount.create({
        data: {
          email: normalizedEmail,
          fullName: dto.fullName.trim(),
          businessName: dto.businessName?.trim() || null,
          passwordHash,
          isOwner: true,
          isActive: true,
        },
      });

      await this.auditService.record(tx, {
        actorId: created.id,
        actorType: 'OWNER',
        action: 'AUTH_OWNER_PROVISIONED',
        entityType: 'OwnerAccount',
        entityId: created.id,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
        metadata: { email: created.email },
      });

      return created;
    });

    return this.toProfileDto(account);
  }

  async login(
    dto: LoginDto,
    meta: RequestMetadata,
  ): Promise<{ profile: OwnerProfileDto; rawSessionToken: string; expiresAt: Date }> {
    const env = validateEnv(process.env);
    const normalizedEmail = dto.email.trim().toLowerCase();
    const now = new Date();

    const account = await this.prisma.ownerAccount.findUnique({
      where: { email: normalizedEmail },
    });

    if (!account) {
      await this.auditService.record(this.prisma, {
        actorType: 'ANONYMOUS',
        action: 'AUTH_LOGIN_FAILED',
        entityType: 'OwnerAccount',
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
        metadata: { email: normalizedEmail, reason: 'ACCOUNT_NOT_FOUND' },
      });
      throw new UnauthorizedException({
        code: 'INVALID_CREDENTIALS',
        message: 'Invalid email or password.',
      });
    }

    if (account.lockedUntil && account.lockedUntil > now) {
      await this.auditService.record(this.prisma, {
        actorId: account.id,
        actorType: 'OWNER',
        action: 'AUTH_LOGIN_LOCKED_ATTEMPT',
        entityType: 'OwnerAccount',
        entityId: account.id,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
      });
      throw new HttpException(
        {
          code: 'ACCOUNT_LOCKED',
          message: 'Too many failed login attempts. Please try again later.',
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    if (!account.isActive) {
      throw new ForbiddenException({
        code: 'ACCOUNT_DISABLED',
        message: 'Account is disabled.',
      });
    }

    const passwordValid = await this.passwordService.verify(account.passwordHash, dto.password);
    if (!passwordValid) {
      const nextFailures = account.failedLoginAttempts + 1;
      const shouldLock = nextFailures >= MAX_FAILED_ATTEMPTS;
      const lockedUntil = shouldLock ? new Date(now.getTime() + LOCKOUT_MINUTES * 60_000) : null;

      await this.prisma.$transaction(async (tx) => {
        await tx.ownerAccount.update({
          where: { id: account.id },
          data: {
            failedLoginAttempts: nextFailures,
            lockedUntil,
          },
        });

        await this.auditService.record(tx, {
          actorId: account.id,
          actorType: 'OWNER',
          action: shouldLock ? 'AUTH_ACCOUNT_LOCKED' : 'AUTH_LOGIN_FAILED',
          entityType: 'OwnerAccount',
          entityId: account.id,
          requestId: meta.requestId,
          ipAddress: meta.ipAddress,
          metadata: { failedLoginAttempts: nextFailures },
        });
      });

      throw new UnauthorizedException({
        code: 'INVALID_CREDENTIALS',
        message: 'Invalid email or password.',
      });
    }

    const rawSessionToken = this.passwordService.generateOpaqueToken(32);
    const tokenHash = this.passwordService.sha256(rawSessionToken);
    const expiresAt = new Date(now.getTime() + env.SESSION_TTL_HOURS * 3600_000);

    const updatedAccount = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.ownerAccount.update({
        where: { id: account.id },
        data: {
          failedLoginAttempts: 0,
          lockedUntil: null,
          lastLoginAt: now,
        },
      });

      const session = await tx.authSession.create({
        data: {
          accountId: account.id,
          tokenHash,
          userAgent: meta.userAgent?.slice(0, 512) ?? null,
          ipAddress: meta.ipAddress?.slice(0, 64) ?? null,
          expiresAt,
        },
      });

      await this.auditService.record(tx, {
        actorId: account.id,
        actorType: 'OWNER',
        action: 'AUTH_LOGIN_SUCCESS',
        entityType: 'AuthSession',
        entityId: session.id,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
      });

      return saved;
    });

    return {
      profile: this.toProfileDto(updatedAccount),
      rawSessionToken,
      expiresAt,
    };
  }

  async logout(sessionId: string, accountId: string, meta: RequestMetadata): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.authSession.updateMany({
        where: { id: sessionId, accountId, revokedAt: null },
        data: { revokedAt: new Date() },
      });

      await this.auditService.record(tx, {
        actorId: accountId,
        actorType: 'OWNER',
        action: 'AUTH_LOGOUT',
        entityType: 'AuthSession',
        entityId: sessionId,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
      });
    });
  }

  async listSessions(
    accountId: string,
    currentSessionId: string,
  ): Promise<AuthSessionSummaryDto[]> {
    const now = new Date();
    const rows = await this.prisma.authSession.findMany({
      where: {
        accountId,
        revokedAt: null,
        expiresAt: { gt: now },
      },
      orderBy: { createdAt: 'desc' },
    });

    return rows.map((row) => ({
      id: row.id,
      userAgent: row.userAgent,
      ipAddress: row.ipAddress,
      expiresAt: row.expiresAt.toISOString(),
      createdAt: row.createdAt.toISOString(),
      isCurrent: row.id === currentSessionId,
    }));
  }

  async revokeSession(
    accountId: string,
    targetSessionId: string,
    meta: RequestMetadata,
  ): Promise<void> {
    const existing = await this.prisma.authSession.findFirst({
      where: { id: targetSessionId, accountId },
    });

    if (!existing) {
      throw new NotFoundException({
        code: 'SESSION_NOT_FOUND',
        message: 'Session not found.',
      });
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.authSession.update({
        where: { id: existing.id },
        data: { revokedAt: new Date() },
      });

      await this.auditService.record(tx, {
        actorId: accountId,
        actorType: 'OWNER',
        action: 'AUTH_SESSION_REVOKED',
        entityType: 'AuthSession',
        entityId: existing.id,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
      });
    });
  }

  async revokeAllSessions(accountId: string, meta: RequestMetadata): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.authSession.updateMany({
        where: { accountId, revokedAt: null },
        data: { revokedAt: new Date() },
      });

      await this.auditService.record(tx, {
        actorId: accountId,
        actorType: 'OWNER',
        action: 'AUTH_SESSIONS_REVOKED_ALL',
        entityType: 'OwnerAccount',
        entityId: accountId,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
      });
    });
  }

  async requestPasswordReset(email: string, meta: RequestMetadata): Promise<void> {
    const normalizedEmail = email.trim().toLowerCase();
    const account = await this.prisma.ownerAccount.findUnique({
      where: { email: normalizedEmail },
    });

    if (!account || !account.isActive) {
      return;
    }

    const rawToken = this.passwordService.generateOpaqueToken(32);
    const tokenHash = this.passwordService.sha256(rawToken);
    const expiresAt = new Date(Date.now() + RESET_TOKEN_TTL_MINUTES * 60_000);

    await this.prisma.$transaction(async (tx) => {
      await tx.passwordResetToken.updateMany({
        where: { accountId: account.id, usedAt: null },
        data: { usedAt: new Date() },
      });

      await tx.passwordResetToken.create({
        data: {
          accountId: account.id,
          tokenHash,
          expiresAt,
        },
      });

      await this.auditService.record(tx, {
        actorId: account.id,
        actorType: 'OWNER',
        action: 'AUTH_PASSWORD_RESET_REQUESTED',
        entityType: 'OwnerAccount',
        entityId: account.id,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
      });
    });

    await this.resetNotifier.sendPasswordResetToken({
      accountId: account.id,
      email: account.email,
      rawToken,
      expiresAt,
    });
  }

  async confirmPasswordReset(
    rawToken: string,
    newPassword: string,
    meta: RequestMetadata,
  ): Promise<void> {
    this.passwordService.validatePolicy(newPassword);
    const tokenHash = this.passwordService.sha256(rawToken);
    const now = new Date();

    const record = await this.prisma.passwordResetToken.findUnique({
      where: { tokenHash },
      include: { account: true },
    });

    if (!record || record.usedAt !== null || record.expiresAt <= now || !record.account.isActive) {
      throw new BadRequestException({
        code: 'INVALID_RESET_TOKEN',
        message: 'Password reset token is invalid or expired.',
      });
    }

    const passwordHash = await this.passwordService.hash(newPassword);

    await this.prisma.$transaction(async (tx) => {
      await tx.passwordResetToken.update({
        where: { id: record.id },
        data: { usedAt: now },
      });

      await tx.ownerAccount.update({
        where: { id: record.accountId },
        data: {
          passwordHash,
          failedLoginAttempts: 0,
          lockedUntil: null,
        },
      });

      await tx.authSession.updateMany({
        where: { accountId: record.accountId, revokedAt: null },
        data: { revokedAt: now },
      });

      await this.auditService.record(tx, {
        actorId: record.accountId,
        actorType: 'OWNER',
        action: 'AUTH_PASSWORD_RESET_COMPLETED',
        entityType: 'OwnerAccount',
        entityId: record.accountId,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
      });
    });
  }

  async changePassword(
    accountId: string,
    currentSessionId: string,
    currentPassword: string,
    newPassword: string,
    meta: RequestMetadata,
  ): Promise<void> {
    const account = await this.prisma.ownerAccount.findUnique({
      where: { id: accountId },
    });
    if (!account) {
      throw new UnauthorizedException({
        code: 'UNAUTHENTICATED',
        message: 'Account not found.',
      });
    }

    const matches = await this.passwordService.verify(account.passwordHash, currentPassword);
    if (!matches) {
      throw new UnauthorizedException({
        code: 'INVALID_CURRENT_PASSWORD',
        message: 'Current password is incorrect.',
      });
    }

    this.passwordService.validatePolicy(newPassword);
    const passwordHash = await this.passwordService.hash(newPassword);
    const now = new Date();

    await this.prisma.$transaction(async (tx) => {
      await tx.ownerAccount.update({
        where: { id: accountId },
        data: { passwordHash },
      });

      await tx.authSession.updateMany({
        where: {
          accountId,
          revokedAt: null,
          id: { not: currentSessionId },
        },
        data: { revokedAt: now },
      });

      await this.auditService.record(tx, {
        actorId: accountId,
        actorType: 'OWNER',
        action: 'AUTH_PASSWORD_CHANGED',
        entityType: 'OwnerAccount',
        entityId: accountId,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
      });
    });
  }

  toProfileDto(account: OwnerAccount): OwnerProfileDto {
    return {
      id: account.id,
      email: account.email,
      fullName: account.fullName,
      businessName: account.businessName,
      isOwner: account.isOwner,
      lastLoginAt: account.lastLoginAt ? account.lastLoginAt.toISOString() : null,
      createdAt: account.createdAt.toISOString(),
    };
  }
}
