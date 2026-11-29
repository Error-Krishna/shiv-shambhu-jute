import {
  CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PERMISSIONS, type Permission } from '@jute/contracts';
import { createHash } from 'node:crypto';
import { validateEnv } from '../../config/env.schema';
import { PrismaService } from '../../database/prisma.service';
import { IS_PUBLIC_KEY } from './auth.decorators';
import type { RequestWithAuth } from './auth.types';

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest<RequestWithAuth>();
    const env = validateEnv(process.env);

    const extracted = this.extractToken(request, env.SESSION_COOKIE_NAME);
    if (!extracted) {
      throw new UnauthorizedException({
        code: 'UNAUTHENTICATED',
        message: 'Authentication required.',
      });
    }

    if (extracted.transport === 'cookie' && MUTATING_METHODS.has(request.method.toUpperCase())) {
      this.verifyCookieCsrfOrigin(request, env.CORS_ORIGINS_LIST);
    }

    const tokenHash = createHash('sha256').update(extracted.token).digest('hex');
    const now = new Date();

    const session = await this.prisma.authSession.findUnique({
      where: { tokenHash },
      include: { account: true },
    });

    if (
      !session ||
      session.revokedAt !== null ||
      session.expiresAt <= now ||
      !session.account.isActive
    ) {
      throw new UnauthorizedException({
        code: 'INVALID_SESSION',
        message: 'Session is invalid or expired.',
      });
    }

    const permissions: Permission[] = session.account.isOwner ? Object.values(PERMISSIONS) : [];

    request.auth = {
      accountId: session.account.id,
      email: session.account.email,
      fullName: session.account.fullName,
      businessName: session.account.businessName,
      isOwner: session.account.isOwner,
      sessionId: session.id,
      permissions,
      authTransport: extracted.transport,
    };

    return true;
  }

  private extractToken(
    request: RequestWithAuth,
    cookieName: string,
  ): { token: string; transport: 'cookie' | 'bearer' } | null {
    const authHeader = request.headers.authorization;
    if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
      const token = authHeader.slice('Bearer '.length).trim();
      if (token.length > 0) {
        return { token, transport: 'bearer' };
      }
    }

    const cookies = request.cookies as Record<string, unknown> | undefined;
    const cookieToken = cookies?.[cookieName];
    if (typeof cookieToken === 'string' && cookieToken.length > 0) {
      return { token: cookieToken, transport: 'cookie' };
    }

    return null;
  }

  private verifyCookieCsrfOrigin(request: RequestWithAuth, allowedOrigins: string[]): void {
    const originHeader = request.headers.origin;
    const refererHeader = request.headers.referer;

    let candidateOrigin: string | undefined;
    if (typeof originHeader === 'string' && originHeader.length > 0) {
      candidateOrigin = originHeader;
    } else if (typeof refererHeader === 'string' && refererHeader.length > 0) {
      try {
        candidateOrigin = new URL(refererHeader).origin;
      } catch {
        candidateOrigin = undefined;
      }
    }

    if (!candidateOrigin || !allowedOrigins.includes(candidateOrigin)) {
      throw new ForbiddenException({
        code: 'CSRF_ORIGIN_MISMATCH',
        message: 'Cross-origin request rejected.',
      });
    }
  }
}
