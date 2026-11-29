import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { PrismaService } from '../src/database/prisma.service';
import { resetTestDatabase } from './db-cleanup';

describe('Foundation Integration (PostgreSQL + Health + OpenAPI + Constraints)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.DATABASE_URL =
      process.env.TEST_DATABASE_URL ??
      'postgresql://jute:jute_dev_only@localhost:5432/jute_test?schema=public';
    process.env.SESSION_SECRET = 'integration-test-session-secret-minimum-32-chars';
    process.env.CORS_ORIGINS = 'http://localhost:3000';
    process.env.SWAGGER_ENABLED = 'true';

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  it('returns liveness and PostgreSQL readiness with x-request-id and security headers', async () => {
    const liveRes = await request(app.getHttpServer())
      .get('/api/v1/health/live')
      .set('x-request-id', 'trace-live-001');

    expect(liveRes.status).toBe(200);
    expect(liveRes.headers['x-request-id']).toBe('trace-live-001');
    expect(liveRes.headers['x-content-type-options']).toBe('nosniff');
    expect(liveRes.body.status).toBe('ok');

    const readyRes = await request(app.getHttpServer()).get('/api/v1/health/ready');
    expect(readyRes.status).toBe(200);
    expect(readyRes.body).toMatchObject({
      status: 'ok',
      checks: { database: 'up' },
    });
  });

  it('exposes OpenAPI specification when SWAGGER_ENABLED=true', async () => {
    const docRes = await request(app.getHttpServer()).get('/api/v1/docs-json');
    expect(docRes.status).toBe(200);
    expect(docRes.body.openapi).toBeDefined();
    expect(docRes.body.paths['/api/v1/health/ready']).toBeDefined();
  });

  it('enforces PostgreSQL single-owner constraint and transaction rollback', async () => {
    await resetTestDatabase(prisma);

    await prisma.ownerAccount.create({
      data: {
        email: 'owner1@example.com',
        fullName: 'Owner One',
        passwordHash: 'placeholder-hash-in-db-test',
        isOwner: true,
      },
    });

    await expect(
      prisma.ownerAccount.create({
        data: {
          email: 'owner2@example.com',
          fullName: 'Owner Two',
          passwordHash: 'placeholder-hash-in-db-test',
          isOwner: true,
        },
      }),
    ).rejects.toThrow();

    await expect(
      prisma.$transaction(async (tx) => {
        await tx.auditEvent.create({
          data: {
            actorType: 'SYSTEM',
            action: 'ROLLBACK_TEST',
            entityType: 'OwnerAccount',
          },
        });
        throw new Error('Force rollback');
      }),
    ).rejects.toThrow('Force rollback');

    const rolledBackCount = await prisma.auditEvent.count({
      where: { action: 'ROLLBACK_TEST' },
    });
    expect(rolledBackCount).toBe(0);

    await prisma.ownerAccount.deleteMany({});
  });
});
