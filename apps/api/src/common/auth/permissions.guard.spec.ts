import { ForbiddenException, type ExecutionContext } from '@nestjs/common';
import type { Reflector } from '@nestjs/core';
import { describe, expect, it } from 'vitest';
import { PERMISSIONS } from '@jute/contracts';
import { PermissionsGuard } from './permissions.guard';

describe('PermissionsGuard', () => {
  const createContext = (permissions: string[] | undefined): ExecutionContext =>
    ({
      getHandler: () => ({}),
      getClass: () => ({}),
      switchToHttp: () => ({
        getRequest: () => ({
          auth: permissions ? { permissions } : undefined,
        }),
      }),
    }) as unknown as ExecutionContext;

  it('allows access when no permissions metadata is required', () => {
    const reflector = { getAllAndOverride: () => undefined } as unknown as Reflector;
    const guard = new PermissionsGuard(reflector);
    expect(guard.canActivate(createContext([PERMISSIONS.OWNER_PROFILE_READ]))).toBe(true);
  });

  it('allows access when authenticated actor holds required permissions', () => {
    const reflector = {
      getAllAndOverride: (key: string) =>
        key === 'permissions' ? [PERMISSIONS.AUDIT_READ] : false,
    } as unknown as Reflector;
    const guard = new PermissionsGuard(reflector);
    expect(
      guard.canActivate(createContext([PERMISSIONS.OWNER_PROFILE_READ, PERMISSIONS.AUDIT_READ])),
    ).toBe(true);
  });

  it('throws ForbiddenException when actor lacks required permission', () => {
    const reflector = {
      getAllAndOverride: (key: string) =>
        key === 'permissions' ? [PERMISSIONS.AUDIT_READ] : false,
    } as unknown as Reflector;
    const guard = new PermissionsGuard(reflector);
    expect(() => guard.canActivate(createContext([PERMISSIONS.OWNER_PROFILE_READ]))).toThrow(
      ForbiddenException,
    );
  });
});
