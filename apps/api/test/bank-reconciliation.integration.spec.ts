import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { PrismaService } from '../src/database/prisma.service';
import { resetTestDatabase } from './db-cleanup';

describe('Bank Statement Reconciliation & Read-Only Provider Integration Tests (Real PostgreSQL)', () => {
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

  it('previews CSV import, deduplicates repeats, suggests advisory matches without auto-confirming, and confirms/rejects manually', async () => {
    const agent = await loginAsOwner();

    // 1. Seed bank account, customer payment (1500.00 NEFT-9901), and posted expense (850.00 UPI-EXP-99)
    const accRes = await agent.post('/api/v1/bank/accounts').set('Origin', origin).send({
      accountLabel: 'HDFC Current',
      bankName: 'HDFC Bank',
      maskedAccountNumber: '12345678904321',
      ifscCode: 'HDFC0001234',
      accountType: 'CURRENT',
    });
    expect(accRes.status).toBe(201);
    expect(accRes.body.maskedAccountNumber).toBe('XXXXXXXXXX4321');

    const cust = await agent
      .post('/api/v1/parties')
      .set('Origin', origin)
      .send({ partyType: 'CUSTOMER', name: 'Shop Buyer' });
    const sale = await agent
      .post('/api/v1/sales')
      .set('Origin', origin)
      .send({
        customerId: cust.body.id,
        invoiceDate: '2026-11-22',
        pricingMode: 'EXCLUSIVE',
        supplyType: 'NO_GST',
        lines: [
          { description: 'Jute Sacks', unitCode: 'piece', quantity: '15', unitRate: '100.00' },
        ],
      });
    await agent.post(`/api/v1/sales/${sale.body.id}/post`).set('Origin', origin).send({});

    const payment = await agent
      .post('/api/v1/payments')
      .set('Origin', origin)
      .send({
        direction: 'INBOUND',
        partyId: cust.body.id,
        paymentDate: '2026-11-23',
        amount: '1500.00',
        mode: 'NEFT',
        referenceNo: 'NEFT-9901',
        allocations: [{ saleId: sale.body.id, amount: '1500.00' }],
      });
    expect(payment.status).toBe(201);

    const cat = await agent
      .post('/api/v1/expenses/categories')
      .set('Origin', origin)
      .send({ name: 'Utilities' });
    const exp = await agent.post('/api/v1/expenses').set('Origin', origin).send({
      categoryId: cat.body.id,
      payeeName: 'WBSEDCL',
      expenseDate: '2026-11-24',
      description: 'Electricity bill',
      amount: '850.00',
      paymentMode: 'UPI',
      referenceNo: 'UPI-EXP-99',
    });
    await agent.post(`/api/v1/expenses/${exp.body.id}/post`).set('Origin', origin).send({});

    // 2. Preview CSV does NOT write transactions to DB
    const csvContent = [
      'Date,Narration,Reference,Debit,Credit',
      '23/11/2026,NEFT CR SHOP BUYER,NEFT-9901,,1500.00',
      '24/11/2026,UPI DR WBSEDCL,UPI-EXP-99,850.00,',
      '25/11/2026,ATM CASH WITHDRAWAL,,200.00,',
    ].join('\n');

    const previewRes = await agent
      .post(`/api/v1/bank/accounts/${accRes.body.id}/import/preview`)
      .set('Origin', origin)
      .attach('file', Buffer.from(csvContent, 'utf8'), {
        filename: 'hdfc-nov.csv',
        contentType: 'text/csv',
      });
    expect(previewRes.status).toBe(200);
    expect(previewRes.body.validRows).toBe(3);
    expect(previewRes.body.duplicateRows).toBe(0);

    const beforeCommitTx = await agent.get(
      `/api/v1/bank/transactions?bankAccountId=${accRes.body.id}`,
    );
    expect(beforeCommitTx.body.items).toHaveLength(0);

    // 3. Commit CSV -> creates transactions & advisory suggestions (NO auto-confirm)
    const commitRes = await agent
      .post(`/api/v1/bank/accounts/${accRes.body.id}/import/commit`)
      .set('Origin', origin)
      .attach('file', Buffer.from(csvContent, 'utf8'), {
        filename: 'hdfc-nov.csv',
        contentType: 'text/csv',
      });
    expect(commitRes.status).toBe(201);
    expect(commitRes.body.importedRows).toBe(3);
    expect(commitRes.body.duplicateRows).toBe(0);

    const txList = await agent.get(`/api/v1/bank/transactions?bankAccountId=${accRes.body.id}`);
    expect(txList.status).toBe(200);
    interface TxListItem {
      id: string;
      direction: string;
      referenceNo: string | null;
      amount: string;
      importState: string;
      linkedPaymentId: string | null;
      matches: Array<{ id: string; targetType: string; targetId: string; decision: string }>;
    }
    const items = txList.body.items as TxListItem[];
    expect(items).toHaveLength(3);

    const creditTx = items.find(
      (item) => item.direction === 'CREDIT' && item.referenceNo === 'NEFT-9901',
    )!;
    const debitExpTx = items.find(
      (item) => item.direction === 'DEBIT' && item.referenceNo === 'UPI-EXP-99',
    )!;
    const debitUnknownTx = items.find((item) => item.amount === '200.00')!;

    expect(creditTx.importState).toBe('MATCH_SUGGESTED');
    expect(creditTx.linkedPaymentId).toBeNull();
    expect(creditTx.matches[0].targetType).toBe('PAYMENT');
    expect(creditTx.matches[0].targetId).toBe(payment.body.id);
    expect(creditTx.matches[0].decision).toBe('SUGGESTED');

    expect(debitExpTx.importState).toBe('MATCH_SUGGESTED');
    expect(debitExpTx.matches[0].targetType).toBe('EXPENSE');
    expect(debitExpTx.matches[0].targetId).toBe(exp.body.id);

    expect(debitUnknownTx.importState).toBe('IMPORTED');

    // 4. Duplicate file re-import rejected explicitly
    const dupFileRes = await agent
      .post(`/api/v1/bank/accounts/${accRes.body.id}/import/commit`)
      .set('Origin', origin)
      .attach('file', Buffer.from(csvContent, 'utf8'), {
        filename: 'hdfc-nov.csv',
        contentType: 'text/csv',
      });
    expect(dupFileRes.status).toBe(409);

    // 5. Re-importing slightly modified CSV containing overlapping row skips duplicate row
    const overlapCsv = [
      'Date,Narration,Reference,Debit,Credit',
      '23/11/2026,NEFT CR SHOP BUYER,NEFT-9901,,1500.00',
      '26/11/2026,IMPS RECEIPT,IMPS-55,,900.00',
    ].join('\n');
    const overlapCommit = await agent
      .post(`/api/v1/bank/accounts/${accRes.body.id}/import/commit`)
      .set('Origin', origin)
      .attach('file', Buffer.from(overlapCsv, 'utf8'), {
        filename: 'hdfc-nov-2.csv',
        contentType: 'text/csv',
      });
    expect(overlapCommit.status).toBe(201);
    expect(overlapCommit.body.importedRows).toBe(1);
    expect(overlapCommit.body.duplicateRows).toBe(1);

    // 6. Manual confirm on creditTx links both sides atomically
    const confirmRes = await agent
      .post(`/api/v1/bank/transactions/${creditTx.id}/confirm`)
      .set('Origin', origin)
      .send({ matchId: creditTx.matches[0].id });
    expect(confirmRes.status).toBe(200);
    expect(confirmRes.body.importState).toBe('CONFIRMED');
    expect(confirmRes.body.linkedPaymentId).toBe(payment.body.id);

    const paymentAfter = await agent.get(`/api/v1/payments/${payment.body.id}`);
    expect(paymentAfter.body.linkedBankTransactionId).toBe(creditTx.id);

    // 7. Reject suggestion & mark non-business
    const rejectRes = await agent
      .post(`/api/v1/bank/transactions/${debitExpTx.id}/reject`)
      .set('Origin', origin)
      .send({ matchId: debitExpTx.matches[0].id, reason: 'Different narration' });
    expect(rejectRes.status).toBe(200);
    expect(rejectRes.body.importState).toBe('NEEDS_REVIEW');

    const nonBizRes = await agent
      .post(`/api/v1/bank/transactions/${debitUnknownTx.id}/mark-non-business`)
      .set('Origin', origin)
      .send({ reason: 'Personal owner withdrawal' });
    expect(nonBizRes.status).toBe(200);
    expect(nonBizRes.body.importState).toBe('REJECTED');
  });

  it('supports read-only bank provider consent lifecycle and sandbox sync explicitly marked non-live without credentials', async () => {
    const agent = await loginAsOwner();

    const accRes = await agent.post('/api/v1/bank/accounts').set('Origin', origin).send({
      accountLabel: 'SBI Factory CC',
      bankName: 'State Bank of India',
      maskedAccountNumber: 'XXXXXX8899',
      ifscCode: 'SBIN0004411',
    });
    expect(accRes.status).toBe(201);

    // Prohibit credentials like password/pin via strict validation
    const badConn = await agent.post('/api/v1/bank/connections').set('Origin', origin).send({
      bankAccountId: accRes.body.id,
      providerCode: 'AA_SANDBOX',
      bankPassword: 'never-allow-passwords',
    });
    expect(badConn.status).toBe(400);

    const connRes = await agent
      .post('/api/v1/bank/connections')
      .set('Origin', origin)
      .send({ bankAccountId: accRes.body.id, providerCode: 'AA_SANDBOX' });
    expect(connRes.status).toBe(201);
    expect(connRes.body.liveMode).toBe(false);
    expect(connRes.body.consentStatus).toBe('PENDING_CONSENT');

    // Sync before active consent rejected
    const syncBeforeConsent = await agent
      .post(`/api/v1/bank/connections/${connRes.body.id}/sync`)
      .set('Origin', origin)
      .send({});
    expect(syncBeforeConsent.status).toBe(409);

    const activateRes = await agent
      .post(`/api/v1/bank/connections/${connRes.body.id}/activate-consent`)
      .set('Origin', origin)
      .send({});
    expect(activateRes.status).toBe(200);
    expect(activateRes.body.consentStatus).toBe('ACTIVE');

    const syncRes = await agent
      .post(`/api/v1/bank/connections/${connRes.body.id}/sync`)
      .set('Origin', origin)
      .send({});
    expect(syncRes.status).toBe(200);
    expect(syncRes.body.liveMode).toBe(false);
    expect(syncRes.body.fetchedCount).toBeGreaterThan(0);
    expect(syncRes.body.importedCount).toBeGreaterThan(0);

    // Repeat sync deduplicates by providerTxId
    const secondSync = await agent
      .post(`/api/v1/bank/connections/${connRes.body.id}/sync`)
      .set('Origin', origin)
      .send({});
    expect(secondSync.status).toBe(200);
    expect(secondSync.body.importedCount).toBe(0);
    expect(secondSync.body.duplicateCount).toBe(syncRes.body.fetchedCount);
  });
});
