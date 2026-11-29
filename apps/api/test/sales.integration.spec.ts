import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { PrismaService } from '../src/database/prisma.service';
import { resetTestDatabase } from './db-cleanup';

describe('Sales, Concurrent FY Invoice Numbering & PDF Integration Tests (Real PostgreSQL)', () => {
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
    await resetTestDatabase(prisma);
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  async function setupSalesContext() {
    await request(app.getHttpServer())
      .post('/api/v1/auth/bootstrap')
      .set('x-bootstrap-token', bootstrapToken)
      .send({ email: ownerEmail, fullName: 'Owner', password: ownerPassword });

    const agent = request.agent(app.getHttpServer());
    await agent.post('/api/v1/auth/login').send({ email: ownerEmail, password: ownerPassword });

    await agent.patch('/api/v1/settings/business').set('Origin', origin).send({
      legalName: 'Shiv Shambhu Jute Mills',
      registeredState: 'West Bengal',
      gstin: '19AAACS1234A1Z5',
      address: 'Howrah, WB',
      invoicePrefix: 'SSJ',
      financialYearStartMonth: 4,
      gstConfigApproved: true,
    });

    const taxRes = await agent
      .post('/api/v1/settings/tax-rates')
      .set('Origin', origin)
      .send({ name: 'GST 12%', ratePercent: '12.00', isApprovedByAccountant: true });

    const customerRes = await agent.post('/api/v1/parties').set('Origin', origin).send({
      partyType: 'CUSTOMER',
      name: 'Kolkata Grain Shop',
      state: 'West Bengal',
      billingAddress: 'Burrabazar, Kolkata',
    });

    return {
      agent,
      taxRateId: taxRes.body.id as string,
      customerId: customerRes.body.id as string,
    };
  }

  it('assigns sequential FY invoice numbers atomically under concurrent posting, never reuses cancelled numbers, and generates PDF', async () => {
    const { agent, taxRateId, customerId } = await setupSalesContext();

    const makeDraft = () =>
      agent
        .post('/api/v1/sales')
        .set('Origin', origin)
        .send({
          customerId,
          invoiceDate: '2026-11-29',
          dueDate: '2026-12-15',
          pricingMode: 'EXCLUSIVE',
          supplyType: 'INTRA_STATE',
          lines: [
            {
              description: '50kg Jute Gunny Bags',
              hsnSacCode: '63051040',
              unitCode: 'piece',
              quantity: '100',
              unitRate: '50.00',
              taxRateId,
            },
          ],
        });

    const d1 = await makeDraft();
    const d2 = await makeDraft();
    expect(d1.status).toBe(201);
    expect(d1.body.invoiceNumber).toBeNull();
    expect(d1.body.totalAmount).toBe('5600.00');

    // Concurrent posts
    const [p1, p2] = await Promise.all([
      agent.post(`/api/v1/sales/${d1.body.id}/post`).set('Origin', origin).send({}),
      agent.post(`/api/v1/sales/${d2.body.id}/post`).set('Origin', origin).send({}),
    ]);

    expect(p1.status).toBe(200);
    expect(p2.status).toBe(200);
    const numbers = [p1.body.invoiceNumber as string, p2.body.invoiceNumber as string].sort();
    expect(numbers).toEqual(['SSJ/2026-27/0001', 'SSJ/2026-27/0002']);

    // Cancel invoice #1 and post a 3rd draft -> must get 0003, never reuse 0001
    const cancelRes = await agent
      .post(`/api/v1/sales/${d1.body.id}/cancel`)
      .set('Origin', origin)
      .send({ reason: 'Buyer changed order quantity' });
    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.status).toBe('CANCELLED');
    expect(cancelRes.body.invoiceNumber).toBe(p1.body.invoiceNumber);

    const d3 = await makeDraft();
    const p3 = await agent.post(`/api/v1/sales/${d3.body.id}/post`).set('Origin', origin).send({});
    expect(p3.status).toBe(200);
    expect(p3.body.invoiceNumber).toBe('SSJ/2026-27/0003');

    // Download PDF for posted sale #2
    const pdfRes = await agent.get(`/api/v1/sales/${d2.body.id}/pdf`);
    expect(pdfRes.status).toBe(200);
    expect(pdfRes.headers['content-type']).toContain('application/pdf');
    expect(
      Buffer.from(pdfRes.body as Uint8Array)
        .subarray(0, 4)
        .toString('utf8'),
    ).toBe('%PDF');

    // Record customer receipt (partial 3000.00) and verify sale balance
    const receiptRes = await agent
      .post('/api/v1/payments')
      .set('Origin', origin)
      .send({
        direction: 'INBOUND',
        partyId: customerId,
        paymentDate: '2026-11-29',
        amount: '3000.00',
        mode: 'UPI',
        referenceNo: 'UPI-887766',
        allocations: [{ saleId: d2.body.id, amount: '3000.00' }],
      });
    expect(receiptRes.status).toBe(201);

    const saleAfterReceipt = await agent.get(`/api/v1/sales/${d2.body.id}`);
    expect(saleAfterReceipt.body.settledReceivedAmount).toBe('3000.00');
    expect(saleAfterReceipt.body.outstandingAmount).toBe('2600.00');
    expect(saleAfterReceipt.body.derivedPaymentStatus).toBe('PARTIALLY_PAID');
  });
});
