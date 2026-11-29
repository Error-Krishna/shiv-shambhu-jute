import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { PrismaService } from '../src/database/prisma.service';
import { resetTestDatabase } from './db-cleanup';

describe('Purchases & Payments Integration Tests (Real PostgreSQL)', () => {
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

  async function setupContext() {
    await request(app.getHttpServer())
      .post('/api/v1/auth/bootstrap')
      .set('x-bootstrap-token', bootstrapToken)
      .send({ email: ownerEmail, fullName: 'Owner', password: ownerPassword });

    const agent = request.agent(app.getHttpServer());
    await agent.post('/api/v1/auth/login').send({ email: ownerEmail, password: ownerPassword });

    await agent.patch('/api/v1/settings/business').set('Origin', origin).send({
      legalName: 'Shiv Shambhu Jute',
      registeredState: 'West Bengal',
      gstin: '19AAACS1234A1Z5',
      gstConfigApproved: true,
    });

    const taxRes = await agent
      .post('/api/v1/settings/tax-rates')
      .set('Origin', origin)
      .send({ name: 'GST 5%', ratePercent: '5.00', isApprovedByAccountant: true });

    const supplierRes = await agent
      .post('/api/v1/parties')
      .set('Origin', origin)
      .send({ partyType: 'SUPPLIER', name: 'Bengal Raw Jute Factory', state: 'West Bengal' });

    return {
      agent,
      taxRateId: taxRes.body.id as string,
      supplierId: supplierRes.body.id as string,
    };
  }

  it('creates draft purchase, prevents editing after post, enforces idempotent posting, and tracks multi-invoice & partial payments', async () => {
    const { agent, taxRateId, supplierId } = await setupContext();

    // Purchase 1: 10 * 100.00 + 5% GST = 1050.00
    const draft1 = await agent
      .post('/api/v1/purchases')
      .set('Origin', origin)
      .send({
        supplierId,
        supplierInvoiceNo: 'SUP-INV-001',
        invoiceDate: '2026-11-25',
        dueDate: '2026-12-10',
        pricingMode: 'EXCLUSIVE',
        supplyType: 'INTRA_STATE',
        lines: [
          {
            description: 'Raw Jute Bales',
            unitCode: 'kg',
            quantity: '10',
            unitRate: '100.00',
            taxRateId,
          },
        ],
      });
    expect(draft1.status).toBe(201);
    expect(draft1.body.status).toBe('DRAFT');
    expect(draft1.body.totalAmount).toBe('1050.00');

    // Post with idempotency key; retry returns same response without error or duplicate
    const p1Id = draft1.body.id as string;
    const post1 = await agent
      .post(`/api/v1/purchases/${p1Id}/post`)
      .set('Origin', origin)
      .set('Idempotency-Key', 'post-p1-key')
      .send({});
    expect(post1.status).toBe(200);
    expect(post1.body.status).toBe('POSTED');
    expect(post1.body.derivedPaymentStatus).toBe('UNPAID');

    const post1Retry = await agent
      .post(`/api/v1/purchases/${p1Id}/post`)
      .set('Origin', origin)
      .set('Idempotency-Key', 'post-p1-key')
      .send({});
    expect(post1Retry.status).toBe(200);
    expect(post1Retry.body.id).toBe(p1Id);

    // Silent edit or delete of posted purchase is blocked
    const editPosted = await agent
      .patch(`/api/v1/purchases/${p1Id}`)
      .set('Origin', origin)
      .send({ notes: 'Silent edit attempt' });
    expect(editPosted.status).toBe(409);

    const deletePosted = await agent.delete(`/api/v1/purchases/${p1Id}`).set('Origin', origin);
    expect(deletePosted.status).toBe(409);

    // Purchase 2: 500.00 (NO_GST)
    const draft2 = await agent
      .post('/api/v1/purchases')
      .set('Origin', origin)
      .send({
        supplierId,
        supplierInvoiceNo: 'SUP-INV-002',
        invoiceDate: '2026-11-26',
        pricingMode: 'EXCLUSIVE',
        supplyType: 'NO_GST',
        lines: [{ description: 'Transport', unitCode: 'trip', quantity: '1', unitRate: '500.00' }],
      });
    const p2Id = draft2.body.id as string;
    await agent.post(`/api/v1/purchases/${p2Id}/post`).set('Origin', origin).send({});

    // One payment of 1200.00 allocated across P1 (700.00) and P2 (300.00), leaving 200.00 advance credit
    const payRes = await agent
      .post('/api/v1/payments')
      .set('Origin', origin)
      .set('Idempotency-Key', 'pay-multi-1')
      .send({
        direction: 'OUTBOUND',
        partyId: supplierId,
        paymentDate: '2026-11-28',
        amount: '1200.00',
        mode: 'NEFT',
        referenceNo: 'UTR998877',
        allocations: [
          { purchaseId: p1Id, amount: '700.00' },
          { purchaseId: p2Id, amount: '300.00' },
        ],
      });
    expect(payRes.status).toBe(201);
    expect(payRes.body.verificationStatus).toBe('VERIFIED');
    expect(payRes.body.allocatedAmount).toBe('1000.00');
    expect(payRes.body.unallocatedBalance).toBe('200.00');

    // Over-allocating remaining 200.00 with 250.00 fails
    const overAlloc = await agent
      .post(`/api/v1/payments/${payRes.body.id}/allocations`)
      .set('Origin', origin)
      .send({ allocations: [{ purchaseId: p1Id, amount: '250.00' }] });
    expect(overAlloc.status).toBe(409);

    // Check P1 derived balances
    const p1Get = await agent.get(`/api/v1/purchases/${p1Id}`);
    expect(p1Get.body.settledPaidAmount).toBe('700.00');
    expect(p1Get.body.outstandingAmount).toBe('350.00');
    expect(p1Get.body.derivedPaymentStatus).toBe('PARTIALLY_PAID');
  });

  it('keeps cheque payments PENDING_CLEARING until cleared, and releases balance if bounced', async () => {
    const { agent, supplierId } = await setupContext();

    const draft = await agent
      .post('/api/v1/purchases')
      .set('Origin', origin)
      .send({
        supplierId,
        supplierInvoiceNo: 'SUP-CHQ-001',
        invoiceDate: '2026-11-28',
        pricingMode: 'EXCLUSIVE',
        supplyType: 'NO_GST',
        lines: [{ description: 'Jute Yarn', unitCode: 'kg', quantity: '10', unitRate: '100.00' }],
      });
    const pId = draft.body.id as string;
    await agent.post(`/api/v1/purchases/${pId}/post`).set('Origin', origin).send({});

    const chqRes = await agent
      .post('/api/v1/payments')
      .set('Origin', origin)
      .send({
        direction: 'OUTBOUND',
        partyId: supplierId,
        paymentDate: '2026-11-29',
        amount: '1000.00',
        mode: 'CHEQUE',
        referenceNo: 'CHQ-554433',
        allocations: [{ purchaseId: pId, amount: '1000.00' }],
      });
    expect(chqRes.status).toBe(201);
    expect(chqRes.body.verificationStatus).toBe('PENDING_CLEARING');

    // Before clearing: invoice must still show UNPAID with pendingClearingAmount = 1000.00
    const beforeClear = await agent.get(`/api/v1/purchases/${pId}`);
    expect(beforeClear.body.settledPaidAmount).toBe('0.00');
    expect(beforeClear.body.pendingClearingAmount).toBe('1000.00');
    expect(beforeClear.body.outstandingAmount).toBe('1000.00');
    expect(beforeClear.body.derivedPaymentStatus).toBe('UNPAID');

    // Clear cheque -> PAID
    const cleared = await agent
      .post(`/api/v1/payments/${chqRes.body.id}/clear`)
      .set('Origin', origin)
      .send({});
    expect(cleared.status).toBe(200);
    expect(cleared.body.verificationStatus).toBe('VERIFIED');

    const afterClear = await agent.get(`/api/v1/purchases/${pId}`);
    expect(afterClear.body.settledPaidAmount).toBe('1000.00');
    expect(afterClear.body.outstandingAmount).toBe('0.00');
    expect(afterClear.body.derivedPaymentStatus).toBe('PAID');

    // Bounce cheque -> reverses allocation and restores UNPAID
    const bounced = await agent
      .post(`/api/v1/payments/${chqRes.body.id}/bounce`)
      .set('Origin', origin)
      .send({ reason: 'Insufficient funds returned by bank' });
    expect(bounced.status).toBe(200);
    expect(bounced.body.verificationStatus).toBe('BOUNCED');

    const afterBounce = await agent.get(`/api/v1/purchases/${pId}`);
    expect(afterBounce.body.settledPaidAmount).toBe('0.00');
    expect(afterBounce.body.outstandingAmount).toBe('1000.00');
    expect(afterBounce.body.derivedPaymentStatus).toBe('UNPAID');
  });
});
