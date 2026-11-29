# Testing Strategy & TDD Workflow

- **Baseline:** Source of Truth v1.1 (Section 10)
- **Last Updated:** 2026-11-29

---

## 1. Strict TDD Loop

Every business rule, security policy, and foundation invariant follows:

1. Write a failing test defining expected behaviour and edge cases.
2. Run the test and confirm it fails for the expected reason.
3. Implement the smallest correct solution.
4. Run the test and verify it passes.
5. Refactor cleanly while keeping tests green.
6. Run the full suite before committing.

---

## 2. Test Layers

| Layer                                   | Tooling                                       | Scope (Phase 1)                                                                                                                                                                                  |
| :-------------------------------------- | :-------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Unit Tests**                          | Vitest (`apps/api`, `apps/web`)               | Env config validation, password policy & Argon2id hashing, token hashing/timing-safe checks, error filter formatting, permission guard logic, redaction helpers.                                 |
| **Integration Tests (Real PostgreSQL)** | Vitest + Supertest + PostgreSQL (`jute_test`) | Prisma migrations, unique/check constraints, transaction rollback on failure, owner bootstrap single-owner invariant, session creation & revocation, lockout persistence, audit event atomicity. |
| **API / Security Tests**                | Supertest against NestJS app + real DB        | `401` unauthenticated, `403` CSRF origin mismatch / invalid bootstrap token, `429` login throttling, `400` strict DTO validation, helmet headers, CORS allowlist, log redaction.                 |
| **E2E Tests**                           | Playwright (`apps/web`)                       | Owner login UI, invalid login feedback, protected route redirect, authenticated dashboard shell, session revocation / logout.                                                                    |

---

## 3. Running Tests

```bash
# Start PostgreSQL via Docker
docker compose -f docker/docker-compose.yml up -d postgres

# Run API unit tests
pnpm --filter @jute/api test:unit

# Run API integration & security tests against real PostgreSQL
pnpm --filter @jute/api test:integration

# Run all workspace tests
pnpm test
```
