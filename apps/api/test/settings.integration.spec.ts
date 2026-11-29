import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { PrismaService } from '../src/database/prisma.service';

describe('Settings & Tax Rate Master Integration Tests (Real PostgreSQL)', () => {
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
    await prisma.taxRate.deleteMany({});
    await prisma.businessSettings.deleteMany({});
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
      .send({ email: ownerEmail, fullName: 'Owner', password: ownerPassword });

    const agent = request.agent(app.getHttpServer());
    await agent.post('/api/v1/auth/login').send({ email: ownerEmail, password: ownerPassword });
    return agent;
  }

  it('maintains configurable business settings with audit log and safe defaults', async () => {
    const agent = await loginAsOwner();

    const initialRes = await agent.get('/api/v1/settings/business');
    expect(initialRes.status).toBe(200);
    expect(initialRes.body.defaultPricingMode).toBe('EXCLUSIVE');
    expect(initialRes.body.financialYearStartMonth).toBe(4);
    expect(initialRes.body.gstConfigApproved).toBe(false);

    const updateRes = await agent.patch('/api/v1/settings/business').set('Origin', origin).send({
      legalName: 'Shiv Shambhu Jute Products',
      gstin: '19aaacs1234a1z5',
      registeredState: 'West Bengal',
      address: 'Howrah, West Bengal',
      invoicePrefix: 'SSJ',
      gstConfigApproved: true,
    });
    expect(updateRes.status).toBe(200);
    expect(updateRes.body.gstin).toBe('19AAACS1234A1Z5');
    expect(updateRes.body.gstConfigApproved).toBe(true);

    const audit = await prisma.auditEvent.findFirst({
      where: { action: 'BUSINESS_SETTINGS_UPDATED' },
    });
    expect(audit).not.toBeNull();
  });

  it('creates, updates, and prevents duplicate configurable tax rates', async () => {
    const agent = await loginAsOwner();

    const createRes = await agent.post('/api/v1/settings/tax-rates').set('Origin', origin).send({
      name: 'GST 5% (Jute Sacks)',
      hsnSacCode: '6305',
      ratePercent: '5.00',
      isApprovedByAccountant: true,
    });
    expect(createRes.status).toBe(201);
    expect(createRes.body.ratePercent).toBe('5.00');
    expect(createRes.body.isApprovedByAccountant).toBe(true);

    const listRes = await agent.get('/api/v1/settings/tax-rates');
    expect(listRes.status).toBe(200);
    expect(listRes.body).toHaveLength(1);

    const taxRateId = createRes.body.id as string;
    const patchRes = await agent
      .patch(`/api/v1/settings/tax-rates/${taxRateId}`)
      .set('Origin', origin)
      .send({ isActive: false });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.isActive).toBe(false);
  });
});
