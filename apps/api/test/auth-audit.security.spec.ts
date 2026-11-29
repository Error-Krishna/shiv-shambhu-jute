import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { PrismaService } from '../src/database/prisma.service';
import {
  PASSWORD_RESET_NOTIFIER,
  type PasswordResetNotifier,
} from '../src/modules/auth/password-reset.notifier';

describe('Auth, Audit & Security Integration Tests (Real PostgreSQL)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let capturedResetTokens: Array<{ email: string; token: string }> = [];

  const bootstrapToken = 'bootstrap-secret-token-minimum-32-characters-long';
  const ownerEmail = 'owner@jute-factory.example';
  const ownerPassword = 'JuteOwner#2026Strong!';

  const testNotifier: PasswordResetNotifier = {
    sendPasswordResetToken: ({ email, rawToken }) => {
      capturedResetTokens.push({ email, token: rawToken });
      return Promise.resolve();
    },
  };

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.DATABASE_URL =
      process.env.TEST_DATABASE_URL ??
      'postgresql://jute:jute_dev_only@localhost:5432/jute_test?schema=public';
    process.env.SESSION_SECRET = 'integration-test-session-secret-minimum-32-chars';
    process.env.CORS_ORIGINS = 'http://localhost:3000';
    process.env.OWNER_BOOTSTRAP_TOKEN = bootstrapToken;
    process.env.SWAGGER_ENABLED = 'false';

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PASSWORD_RESET_NOTIFIER)
      .useValue(testNotifier)
      .compile();

    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
  });

  beforeEach(async () => {
    capturedResetTokens = [];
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

  async function provisionOwner(): Promise<{ id: string; email: string }> {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/bootstrap')
      .set('x-bootstrap-token', bootstrapToken)
      .send({
        email: ownerEmail,
        fullName: 'Shiv Shambhu Owner',
        businessName: 'Shiv Shambhu Jute',
        password: ownerPassword,
      });
    expect(res.status).toBe(201);
    return res.body as { id: string; email: string };
  }

  it('rejects bootstrap with invalid token and prevents second owner provisioning', async () => {
    const badRes = await request(app.getHttpServer())
      .post('/api/v1/auth/bootstrap')
      .set('x-bootstrap-token', 'wrong-bootstrap-token')
      .send({
        email: ownerEmail,
        fullName: 'Attacker',
        password: ownerPassword,
      });
    expect(badRes.status).toBe(403);

    await provisionOwner();

    const secondRes = await request(app.getHttpServer())
      .post('/api/v1/auth/bootstrap')
      .set('x-bootstrap-token', bootstrapToken)
      .send({
        email: 'second@jute-factory.example',
        fullName: 'Second Owner',
        password: ownerPassword,
      });
    expect(secondRes.status).toBe(409);

    const audit = await prisma.auditEvent.findFirst({
      where: { action: 'AUTH_OWNER_PROVISIONED' },
    });
    expect(audit).not.toBeNull();
  });

  it('logs in with HttpOnly cookie, accesses profile/audit, enforces CSRF origin on cookie mutations, and revokes session on logout', async () => {
    await provisionOwner();

    // Unauthenticated access returns 401
    const unauthRes = await request(app.getHttpServer()).get('/api/v1/owner-profile');
    expect(unauthRes.status).toBe(401);

    // Login sets HttpOnly SameSite cookie and never returns passwordHash
    const loginRes = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: ownerEmail, password: ownerPassword });
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.profile.email).toBe(ownerEmail);
    expect(loginRes.body.profile.passwordHash).toBeUndefined();

    const cookies = loginRes.headers['set-cookie'] as unknown as string[];
    expect(cookies).toBeDefined();
    expect(cookies[0]).toContain('HttpOnly');
    expect(cookies[0]).toContain('SameSite=Lax');

    const agent = request.agent(app.getHttpServer());
    await agent.post('/api/v1/auth/login').send({ email: ownerEmail, password: ownerPassword });

    const meRes = await agent.get('/api/v1/auth/me');
    expect(meRes.status).toBe(200);
    expect(meRes.body.email).toBe(ownerEmail);

    // Cross-origin cookie mutation without allowed Origin is blocked (CSRF defense)
    const csrfBlocked = await agent
      .patch('/api/v1/owner-profile')
      .set('Origin', 'https://evil-site.example')
      .send({ fullName: 'Hacked Name' });
    expect(csrfBlocked.status).toBe(403);

    // Allowed Origin succeeds and writes AuditEvent
    const updateRes = await agent
      .patch('/api/v1/owner-profile')
      .set('Origin', 'http://localhost:3000')
      .send({ fullName: 'Updated Owner Name', businessName: 'Shiv Shambhu Jute Mills' });
    expect(updateRes.status).toBe(200);
    expect(updateRes.body.fullName).toBe('Updated Owner Name');

    const auditRes = await agent.get('/api/v1/audit-events?page=1&pageSize=10');
    expect(auditRes.status).toBe(200);
    const auditBody = auditRes.body as { items: Array<{ action: string }> };
    expect(auditBody.items.some((e) => e.action === 'OWNER_PROFILE_UPDATED')).toBe(true);

    // Logout immediately invalidates session
    const logoutRes = await agent
      .post('/api/v1/auth/logout')
      .set('Origin', 'http://localhost:3000');
    expect(logoutRes.status).toBe(200);

    const afterLogout = await agent.get('/api/v1/auth/me');
    expect(afterLogout.status).toBe(401);
  });

  it('locks account after 5 failed logins and blocks even valid password until lockout expires', async () => {
    await provisionOwner();

    for (let i = 0; i < 5; i += 1) {
      const failRes = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email: ownerEmail, password: 'WrongPassword#2026!' });
      expect(failRes.status).toBe(401);
    }

    const lockedRes = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: ownerEmail, password: ownerPassword });
    expect(lockedRes.status).toBe(429);

    const lockAudit = await prisma.auditEvent.findFirst({
      where: { action: 'AUTH_ACCOUNT_LOCKED' },
    });
    expect(lockAudit).not.toBeNull();
  });

  it('executes safe password reset without exposing token in HTTP response and invalidates all active sessions', async () => {
    await provisionOwner();

    const agent = request.agent(app.getHttpServer());
    await agent.post('/api/v1/auth/login').send({ email: ownerEmail, password: ownerPassword });

    const reqResetRes = await request(app.getHttpServer())
      .post('/api/v1/auth/password-reset/request')
      .send({ email: ownerEmail });
    expect(reqResetRes.status).toBe(200);
    expect(JSON.stringify(reqResetRes.body)).not.toContain(
      capturedResetTokens[0]?.token ?? 'missing',
    );
    expect(capturedResetTokens).toHaveLength(1);

    const newPassword = 'NewJuteOwner#2026Ultra!';
    const confirmRes = await request(app.getHttpServer())
      .post('/api/v1/auth/password-reset/confirm')
      .send({ token: capturedResetTokens[0].token, newPassword });
    expect(confirmRes.status).toBe(200);

    // Prior session must be invalidated immediately
    const staleSessionRes = await agent.get('/api/v1/auth/me');
    expect(staleSessionRes.status).toBe(401);

    // Reusing reset token must fail
    const reuseRes = await request(app.getHttpServer())
      .post('/api/v1/auth/password-reset/confirm')
      .send({ token: capturedResetTokens[0].token, newPassword });
    expect(reuseRes.status).toBe(400);

    // New password works
    const loginNewRes = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: ownerEmail, password: newPassword });
    expect(loginNewRes.status).toBe(200);
  });

  it('prevents IDOR when revoking sessions across accounts', async () => {
    const owner = await provisionOwner();
    const delegated = await prisma.ownerAccount.create({
      data: {
        email: 'other-user@jute-factory.example',
        fullName: 'Other User',
        passwordHash: 'not-used',
        isOwner: false,
      },
    });

    const foreignSession = await prisma.authSession.create({
      data: {
        accountId: delegated.id,
        tokenHash: 'a'.repeat(64),
        expiresAt: new Date(Date.now() + 3600_000),
      },
    });

    const agent = request.agent(app.getHttpServer());
    await agent.post('/api/v1/auth/login').send({ email: ownerEmail, password: ownerPassword });

    const idorRes = await agent
      .delete(`/api/v1/auth/sessions/${foreignSession.id}`)
      .set('Origin', 'http://localhost:3000');
    expect(idorRes.status).toBe(404);
    expect(owner.id).not.toBe(delegated.id);
  });

  it('omits Access-Control-Allow-Origin for disallowed origins and enforces rate limiting on sensitive auth endpoints', async () => {
    const corsProbe = await request(app.getHttpServer())
      .get('/api/v1/health/live')
      .set('Origin', 'https://evil-site.example');
    expect(corsProbe.headers['access-control-allow-origin']).toBeUndefined();

    const allowedProbe = await request(app.getHttpServer())
      .get('/api/v1/health/live')
      .set('Origin', 'http://localhost:3000');
    expect(allowedProbe.headers['access-control-allow-origin']).toBe('http://localhost:3000');

    // Exceed 10 req/min limit on password-reset/request
    let throttledStatus = 200;
    for (let i = 0; i < 12; i += 1) {
      const res = await request(app.getHttpServer())
        .post('/api/v1/auth/password-reset/request')
        .send({ email: ownerEmail });
      if (res.status === 429) {
        throttledStatus = 429;
        break;
      }
    }
    expect(throttledStatus).toBe(429);
  });
});
