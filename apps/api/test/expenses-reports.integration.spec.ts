import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { PrismaService } from '../src/database/prisma.service';
import { resetTestDatabase } from './db-cleanup';

describe('Expenses, Dashboard & Reports Integration Tests (Real PostgreSQL)', () => {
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

  async function loginAsOwner() {
    await request(app.getHttpServer())
      .post('/api/v1/auth/bootstrap')
      .set('x-bootstrap-token', bootstrapToken)
      .send({ email: ownerEmail, fullName: 'Owner', password: ownerPassword });

    const agent = request.agent(app.getHttpServer());
    await agent.post('/api/v1/auth/login').send({ email: ownerEmail, password: ownerPassword });
    return agent;
  }

  it('manages expense categories, expense draft/post/partial payments, and reconciles dashboard totals accurately without inventing net profit', async () => {
    const agent = await loginAsOwner();

    // 1. Create expense category & expense
    const catRes = await agent
      .post('/api/v1/expenses/categories')
      .set('Origin', origin)
      .send({ name: 'Electricity & Power', description: 'Factory power bills' });
    expect(catRes.status).toBe(201);

    const expDraft = await agent.post('/api/v1/expenses').set('Origin', origin).send({
      categoryId: catRes.body.id,
      payeeName: 'WBSEDCL Power',
      expenseDate: '2026-11-20',
      description: 'November electricity bill',
      amount: '2500.00',
      paymentMode: 'NEFT',
    });
    expect(expDraft.status).toBe(201);
    expect(expDraft.body.status).toBe('DRAFT');

    const expPosted = await agent
      .post(`/api/v1/expenses/${expDraft.body.id}/post`)
      .set('Origin', origin)
      .send({});
    expect(expPosted.status).toBe(200);
    expect(expPosted.body.derivedPaymentStatus).toBe('UNPAID');

    // Partial expense payment (1000.00 of 2500.00)
    const expPay = await agent
      .post(`/api/v1/expenses/${expDraft.body.id}/payments`)
      .set('Origin', origin)
      .send({
        paymentDate: '2026-11-22',
        amount: '1000.00',
        mode: 'UPI',
        referenceNo: 'UPI-EXP-1',
      });
    expect(expPay.status).toBe(200);
    expect(expPay.body.paidAmount).toBe('1000.00');
    expect(expPay.body.outstandingAmount).toBe('1500.00');
    expect(expPay.body.derivedPaymentStatus).toBe('PARTIALLY_PAID');

    // 2. Create 1 posted purchase (1000.00, 400.00 paid) & 1 posted sale (3000.00, 1200.00 received)
    const sup = await agent
      .post('/api/v1/parties')
      .set('Origin', origin)
      .send({ partyType: 'SUPPLIER', name: 'Raw Supplier' });
    const cust = await agent
      .post('/api/v1/parties')
      .set('Origin', origin)
      .send({ partyType: 'CUSTOMER', name: 'Shop Buyer' });

    const pur = await agent
      .post('/api/v1/purchases')
      .set('Origin', origin)
      .send({
        supplierId: sup.body.id,
        supplierInvoiceNo: 'P-100',
        invoiceDate: '2026-11-18',
        pricingMode: 'EXCLUSIVE',
        supplyType: 'NO_GST',
        lines: [{ description: 'Jute', unitCode: 'kg', quantity: '10', unitRate: '100.00' }],
      });
    await agent.post(`/api/v1/purchases/${pur.body.id}/post`).set('Origin', origin).send({});
    await agent
      .post('/api/v1/payments')
      .set('Origin', origin)
      .send({
        direction: 'OUTBOUND',
        partyId: sup.body.id,
        paymentDate: '2026-11-19',
        amount: '400.00',
        mode: 'CASH',
        allocations: [{ purchaseId: pur.body.id, amount: '400.00' }],
      });

    const sale = await agent
      .post('/api/v1/sales')
      .set('Origin', origin)
      .send({
        customerId: cust.body.id,
        invoiceDate: '2026-11-21',
        pricingMode: 'EXCLUSIVE',
        supplyType: 'NO_GST',
        lines: [{ description: 'Bags', unitCode: 'piece', quantity: '30', unitRate: '100.00' }],
      });
    await agent.post(`/api/v1/sales/${sale.body.id}/post`).set('Origin', origin).send({});
    await agent
      .post('/api/v1/payments')
      .set('Origin', origin)
      .send({
        direction: 'INBOUND',
        partyId: cust.body.id,
        paymentDate: '2026-11-23',
        amount: '1500.00',
        mode: 'NEFT',
        allocations: [{ saleId: sale.body.id, amount: '1200.00' }],
      });

    // 3. Verify Dashboard totals reconcile identically and netProfit is explicitly UNAVAILABLE
    const dash = await agent.get('/api/v1/reports/dashboard?fromDate=2026-11-01&toDate=2026-11-30');
    expect(dash.status).toBe(200);
    expect(dash.body.sales.postedTotal).toBe('3000.00');
    expect(dash.body.sales.settledCollected).toBe('1200.00');
    expect(dash.body.sales.outstandingReceivables).toBe('1800.00');
    expect(dash.body.purchases.postedTotal).toBe('1000.00');
    expect(dash.body.purchases.settledPaid).toBe('400.00');
    expect(dash.body.purchases.outstandingPayables).toBe('600.00');
    expect(dash.body.cashAndBankMovement.inboundVerifiedTotal).toBe('1500.00');
    expect(dash.body.cashAndBankMovement.unallocatedCustomerCredits).toBe('300.00');
    expect(dash.body.expenses.postedTotal).toBe('2500.00');
    expect(dash.body.expenses.paidTotal).toBe('1000.00');
    expect(dash.body.expenses.outstandingTotal).toBe('1500.00');
    expect(dash.body.netProfit.status).toBe('UNAVAILABLE');

    // 4. Verify CSV export works and drill-down reports work
    const csvRes = await agent.get(
      '/api/v1/reports/export?type=sales&fromDate=2026-11-01&toDate=2026-11-30',
    );
    expect(csvRes.status).toBe(200);
    expect(csvRes.headers['content-type']).toContain('text/csv');
    expect(csvRes.text).toContain('Shop Buyer');

    const trendsRes = await agent.get(
      '/api/v1/reports/trends?fromDate=2026-11-01&toDate=2026-11-30',
    );
    expect(trendsRes.status).toBe(200);
    expect(Array.isArray(trendsRes.body)).toBe(true);
    expect(trendsRes.body.length).toBeGreaterThan(0);

    const receivablesRes = await agent.get('/api/v1/reports/receivables');
    expect(receivablesRes.status).toBe(200);
    expect(receivablesRes.body).toHaveLength(1);
    expect(receivablesRes.body[0].outstandingAmount).toBe('1800.00');

    const payablesRes = await agent.get('/api/v1/reports/payables');
    expect(payablesRes.status).toBe(200);
    expect(payablesRes.body).toHaveLength(1);
    expect(payablesRes.body[0].outstandingAmount).toBe('600.00');
  });

  it('rejects expense overpayment and unsafe attachments, and streams private PDF receipt safely', async () => {
    const agent = await loginAsOwner();

    const catRes = await agent
      .post('/api/v1/expenses/categories')
      .set('Origin', origin)
      .send({ name: 'Maintenance' });
    expect(catRes.status).toBe(201);

    const expRes = await agent.post('/api/v1/expenses').set('Origin', origin).send({
      categoryId: catRes.body.id,
      payeeName: 'Mill Mechanic',
      expenseDate: '2026-11-25',
      description: 'Loom belt replacement',
      amount: '800.00',
      paymentMode: 'CASH',
    });
    expect(expRes.status).toBe(201);
    await agent.post(`/api/v1/expenses/${expRes.body.id}/post`).set('Origin', origin).send({});

    // Overpayment rejected
    const overpayRes = await agent
      .post(`/api/v1/expenses/${expRes.body.id}/payments`)
      .set('Origin', origin)
      .send({ paymentDate: '2026-11-25', amount: '900.00', mode: 'CASH' });
    expect(overpayRes.status).toBe(400);
    expect(overpayRes.body.code).toBe('EXPENSE_OVERPAYMENT_REJECTED');

    // Spoofed executable rejected
    const badFileRes = await agent
      .post(`/api/v1/expenses/${expRes.body.id}/attachment`)
      .set('Origin', origin)
      .attach('file', Buffer.from('MZ\x90\x00fake-exe'), {
        filename: 'receipt.pdf',
        contentType: 'application/pdf',
      });
    expect(badFileRes.status).toBe(400);

    // Valid PDF uploaded and downloaded privately
    const pdfPayload = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n');
    const goodFileRes = await agent
      .post(`/api/v1/expenses/${expRes.body.id}/attachment`)
      .set('Origin', origin)
      .attach('file', pdfPayload, {
        filename: 'mechanic-bill.pdf',
        contentType: 'application/pdf',
      });
    expect(goodFileRes.status).toBe(200);
    expect(goodFileRes.body.hasAttachment).toBe(true);

    const downloadRes = await agent.get(`/api/v1/expenses/${expRes.body.id}/attachment`);
    expect(downloadRes.status).toBe(200);
    expect(downloadRes.headers['x-content-type-options']).toBe('nosniff');
    expect(downloadRes.headers['content-type']).toContain('application/pdf');
    expect(Buffer.from(downloadRes.body).subarray(0, 5).toString('ascii')).toBe('%PDF-');
  });
});
