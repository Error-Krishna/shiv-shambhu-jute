import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { PrismaService } from '../src/database/prisma.service';

describe('Catalog & Units Integration Tests (Real PostgreSQL)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  const bootstrapToken = 'bootstrap-secret-token-minimum-32-characters-long';
  const ownerEmail = 'owner@jute-factory.example';
  const ownerPassword = 'JuteOwner#2026Strong!';
  const origin = 'http://localhost:3000';

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.DATABASE_URL =
      process.env.TEST_DATABASE_URL ??
      'postgresql://jute:jute_dev_only@localhost:5432/jute_test?schema=public';
    process.env.SESSION_SECRET = 'integration-test-session-secret-minimum-32-chars';
    process.env.CORS_ORIGINS = origin;
    process.env.OWNER_BOOTSTRAP_TOKEN = bootstrapToken;
    process.env.SWAGGER_ENABLED = 'false';

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
  });

  beforeEach(async () => {
    await prisma.catalogItem.deleteMany({});
    await prisma.unit.deleteMany({});
    await prisma.auditEvent.deleteMany({});
    await prisma.passwordResetToken.deleteMany({});
    await prisma.authSession.deleteMany({});
    await prisma.ownerAccount.deleteMany({});
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  async function loginAsOwner() {
    await request(app.getHttpServer())
      .post('/api/v1/auth/bootstrap')
      .set('x-bootstrap-token', bootstrapToken)
      .send({
        email: ownerEmail,
        fullName: 'Owner',
        password: ownerPassword,
      });

    const agent = request.agent(app.getHttpServer());
    await agent.post('/api/v1/auth/login').send({ email: ownerEmail, password: ownerPassword });
    return agent;
  }

  it('rejects unauthenticated access to catalog endpoints', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/catalog/items');
    expect(res.status).toBe(401);
  });

  it('creates units with unique normalized code and rejects duplicate unit codes', async () => {
    const agent = await loginAsOwner();

    const unitRes = await agent
      .post('/api/v1/catalog/units')
      .set('Origin', origin)
      .send({ code: 'KG', name: 'Kilogram' });
    expect(unitRes.status).toBe(201);
    expect(unitRes.body.code).toBe('kg');

    const dupUnitRes = await agent
      .post('/api/v1/catalog/units')
      .set('Origin', origin)
      .send({ code: 'kg', name: 'Kilograms' });
    expect(dupUnitRes.status).toBe(409);
  });

  it('creates, searches, updates with decimal-string rates, and archives catalog items without stock fields', async () => {
    const agent = await loginAsOwner();

    const unitRes = await agent
      .post('/api/v1/catalog/units')
      .set('Origin', origin)
      .send({ code: 'piece', name: 'Piece' });
    const unitId = unitRes.body.id as string;

    const itemRes = await agent.post('/api/v1/catalog/items').set('Origin', origin).send({
      kind: 'FINISHED_GOOD',
      name: '50kg Hessian Jute Sack',
      skuCode: 'jute-50kg',
      unitId,
      hsnSacCode: '63051040',
      referenceRate: '64.50',
      isPurchasable: false,
      isSalable: true,
    });
    expect(itemRes.status).toBe(201);
    expect(itemRes.body.skuCode).toBe('JUTE-50KG');
    expect(itemRes.body.referenceRate).toBe('64.50');
    expect(itemRes.body.unit.code).toBe('piece');
    expect(itemRes.body.stockBalance).toBeUndefined();

    // Rejects invalid usage where neither purchasable nor salable
    const invalidUsage = await agent.post('/api/v1/catalog/items').set('Origin', origin).send({
      kind: 'RAW_MATERIAL',
      name: 'Invalid Usage Item',
      unitId,
      isPurchasable: false,
      isSalable: false,
    });
    expect(invalidUsage.status).toBe(400);

    // Search & filter by kind
    const listRes = await agent.get('/api/v1/catalog/items?kind=FINISHED_GOOD&search=hessian');
    expect(listRes.status).toBe(200);
    expect(listRes.body.meta.totalItems).toBe(1);

    // Update with optimistic concurrency
    const itemId = itemRes.body.id as string;
    const updateRes = await agent
      .patch(`/api/v1/catalog/items/${itemId}`)
      .set('Origin', origin)
      .send({ referenceRate: '68.25', expectedVersion: 1 });
    expect(updateRes.status).toBe(200);
    expect(updateRes.body.referenceRate).toBe('68.25');
    expect(updateRes.body.version).toBe(2);

    // Archive and verify hidden by default
    const archiveRes = await agent
      .post(`/api/v1/catalog/items/${itemId}/archive`)
      .set('Origin', origin)
      .send({});
    expect(archiveRes.status).toBe(200);
    expect(archiveRes.body.isActive).toBe(false);

    const activeList = await agent.get('/api/v1/catalog/items');
    expect(activeList.body.meta.totalItems).toBe(0);

    const auditCount = await prisma.auditEvent.count({
      where: { entityType: 'CatalogItem' },
    });
    expect(auditCount).toBe(3);
  });
});
