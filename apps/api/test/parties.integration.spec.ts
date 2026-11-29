import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { PrismaService } from '../src/database/prisma.service';

describe('Parties Integration & Security Tests (Real PostgreSQL)', () => {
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
    await prisma.party.deleteMany({});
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

  it('rejects unauthenticated access to parties endpoints', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/parties');
    expect(res.status).toBe(401);
  });

  it('creates supplier, buyer, and BOTH parties, filters BOTH accurately, and audits changes', async () => {
    const agent = await loginAsOwner();

    const supplierRes = await agent.post('/api/v1/parties').set('Origin', origin).send({
      partyType: 'SUPPLIER',
      name: 'Hooghly Jute Mill Ltd.',
      phone: '+91 98300 11223',
      gstin: '19aaach1234f1z2',
      state: 'West Bengal',
    });
    expect(supplierRes.status).toBe(201);
    expect(supplierRes.body.gstin).toBe('19AAACH1234F1Z2');

    const bothRes = await agent.post('/api/v1/parties').set('Origin', origin).send({
      partyType: 'BOTH',
      name: 'Delta Gunny Traders',
      phone: '9830099887',
    });
    expect(bothRes.status).toBe(201);

    const customerRes = await agent.post('/api/v1/parties').set('Origin', origin).send({
      partyType: 'CUSTOMER',
      name: 'Kolkata Bag Emporium',
      phone: '9831122334',
    });
    expect(customerRes.status).toBe(201);

    // Filter SUPPLIER should include SUPPLIER + BOTH
    const suppliersList = await agent.get('/api/v1/parties?partyType=SUPPLIER');
    expect(suppliersList.status).toBe(200);
    expect(suppliersList.body.meta.totalItems).toBe(2);

    // Filter CUSTOMER should include CUSTOMER + BOTH
    const customersList = await agent.get('/api/v1/parties?partyType=CUSTOMER');
    expect(customersList.status).toBe(200);
    expect(customersList.body.meta.totalItems).toBe(2);

    // Search by normalized phone or GSTIN
    const searchRes = await agent.get('/api/v1/parties?search=19aaach1234f1z2');
    expect(searchRes.status).toBe(200);
    expect(searchRes.body.items).toHaveLength(1);
    expect(searchRes.body.items[0].id).toBe(supplierRes.body.id);

    const auditCreated = await prisma.auditEvent.count({ where: { action: 'PARTY_CREATED' } });
    expect(auditCreated).toBe(3);
  });

  it('detects likely duplicates on normalized name, phone, and GSTIN and allows explicit override', async () => {
    const agent = await loginAsOwner();

    await agent.post('/api/v1/parties').set('Origin', origin).send({
      partyType: 'SUPPLIER',
      name: 'Bengal Jute Mills Pvt. Ltd.',
      phone: '+91 98300-11223',
      gstin: '19AAACB1234C1Z5',
    });

    // Duplicate lookup endpoint
    const dupCheck = await agent.get(
      '/api/v1/parties/duplicates?name=Bengal%20Jute%20Mills&phone=09830011223',
    );
    expect(dupCheck.status).toBe(200);
    expect(dupCheck.body).toHaveLength(1);
    expect(dupCheck.body[0].reasons).toContain('MATCHING_PHONE');
    expect(dupCheck.body[0].reasons).toContain('SIMILAR_NAME');

    // Create without confirmCreateDuplicate returns 409
    const blockedDup = await agent.post('/api/v1/parties').set('Origin', origin).send({
      partyType: 'SUPPLIER',
      name: 'Bengal Jute Mills',
      phone: '9830011223',
    });
    expect(blockedDup.status).toBe(409);
    expect(blockedDup.body.code).toBe('POTENTIAL_DUPLICATE_PARTY');

    // Explicit confirmCreateDuplicate=true succeeds
    const confirmedDup = await agent.post('/api/v1/parties').set('Origin', origin).send({
      partyType: 'SUPPLIER',
      name: 'Bengal Jute Mills Branch 2',
      phone: '9830011223',
      confirmCreateDuplicate: true,
    });
    expect(confirmedDup.status).toBe(201);
  });

  it('enforces optimistic concurrency on update and supports soft archive/restore', async () => {
    const agent = await loginAsOwner();

    const created = await agent
      .post('/api/v1/parties')
      .set('Origin', origin)
      .send({ partyType: 'CUSTOMER', name: 'Shyam Retailers' });

    const id = created.body.id as string;

    const updated = await agent
      .patch(`/api/v1/parties/${id}`)
      .set('Origin', origin)
      .send({ name: 'Shyam Retailers & Co', expectedVersion: 1 });
    expect(updated.status).toBe(200);
    expect(updated.body.version).toBe(2);

    // Stale version fails with 409
    const staleUpdate = await agent
      .patch(`/api/v1/parties/${id}`)
      .set('Origin', origin)
      .send({ name: 'Overwrite Attempt', expectedVersion: 1 });
    expect(staleUpdate.status).toBe(409);

    // Archive hides from default listing; restore brings back
    const archiveRes = await agent
      .post(`/api/v1/parties/${id}/archive`)
      .set('Origin', origin)
      .send({});
    expect(archiveRes.status).toBe(200);
    expect(archiveRes.body.isActive).toBe(false);

    const activeList = await agent.get('/api/v1/parties');
    expect(activeList.body.meta.totalItems).toBe(0);

    const restoreRes = await agent
      .post(`/api/v1/parties/${id}/restore`)
      .set('Origin', origin)
      .send({});
    expect(restoreRes.status).toBe(200);
    expect(restoreRes.body.isActive).toBe(true);
  });
});
