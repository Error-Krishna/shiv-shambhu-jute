# System Architecture

- **Product:** Jute Manufacturing Business Management System
- **Architecture Style:** Modular Monolith (pnpm workspace monorepo)
- **Baseline:** Source of Truth v1.1
- **Last Updated:** 2026-11-29

---

## 1. High-Level Architecture Diagram

```mermaid
flowchart TB
    Browser["Web Browser (Next.js App Router + TypeScript)"]
    Mobile["Future Android Client (React Native + Expo, Phase 10)"]
    API["NestJS Modular Monolith API (/api/v1 + OpenAPI)"]
    DB[("PostgreSQL (Prisma ORM + ACID Transactions)")]
    Storage[("Private Object Storage (Phase 7+: Statements/PDFs)")]
    BankProvider["Regulated Read-Only Bank Provider (Phase 8+)"]

    Browser -->|"HTTPS / JSON / HttpOnly Cookie + Origin Check"| API
    Mobile -.->|"HTTPS / JSON / Bearer Session Token (Future)"| API
    API -->|"Parameterized Queries / Row Locks / Migrations"| DB
    API -.->|"Signed URLs (Future)"| Storage
    API -.->|"Consent-based Read-Only Sync (Future)"| BankProvider
```

---

## 2. Modular Monolith Structure (`apps/api`)

All domain logic lives in cohesive modules inside `apps/api/src/modules/`. Modules communicate through explicit service interfaces and share a single PostgreSQL database with transaction boundaries.

### Phase 1 Foundation Modules (Implemented in Phase 1)

- `config/`: Environment schema validation (fail-fast at startup).
- `database/`: Prisma client lifecycle, health probe (`SELECT 1`), transaction wrapper.
- `common/`: Correlation/Request ID middleware, Pino structured logger with sensitive-field redaction, global HTTP exception filter (standardized error envelope without stack/SQL leaks), validation pipe, `PermissionsGuard` + `AuthGuard`, CSRF Origin guard for cookie mutations.
- `auth/`: Single-owner authentication, Argon2id password hashing, revocable `AuthSession` lifecycle, login rate limiting & account lockout, single-use password reset token flow, secure one-time owner bootstrap provisioning.
- `owner-profile/`: Authenticated owner profile retrieval and audited profile updates.
- `audit/`: Transactional `AuditService.record(tx, ...)` and paginated owner-only `GET /api/v1/audit-events` query endpoint.
- `health/`: `GET /api/v1/health/live` and `GET /api/v1/health/ready` (DB readiness).

### Planned Domain Modules (Deferred to Phases 2–8; NOT scaffolded in Phase 1)

- `parties/` (Phase 2)
- `catalog/` (Phase 2)
- `purchases/` (Phase 3)
- `sales/` (Phase 4)
- `payments/` (Phases 3–4)
- `expenses/` (Phase 5, conditional on client approval)
- `reports/` (Phase 6)
- `bank-reconciliation/` (Phases 7–8)
- `settings/` (As GST/invoice configuration rules are confirmed)

> **Explicitly Excluded:** `inventory/`, `warehouse/`, `production/`, `payroll/` modules are out of MVP scope per Source of Truth v1.1.

---

## 3. Request Lifecycle & Security Boundaries

1. **Ingress:** Security headers (`helmet`), strict CORS allowlist, `RequestIdMiddleware` attaches/propagates `x-request-id`.
2. **Logging:** Structured JSON logs via Pino with automatic redaction (`password`, `passwordHash`, `token`, `authorization`, `cookie`, `secret`, `otp`, `pin`, `accountNumber`).
3. **Validation:** Global `ValidationPipe` (`whitelist: true`, `forbidNonWhitelisted: true`, `transform: true`).
4. **Authentication & Authorization:** Server-side `AuthGuard` validates hashed session token against `AuthSession` (`revokedAt IS NULL`, `expiresAt > NOW()`, `account.isActive = true`). `PermissionsGuard` enforces `@RequirePermissions(...)` so future delegated roles plug in cleanly without changing endpoints.
5. **CSRF Defense:** State-changing requests using cookie authentication enforce `Origin`/`Referer` allowlist verification (or explicit `Bearer` token when mobile client is introduced later).
6. **Persistence & Audit:** Security events and financial mutations write `AuditEvent` records inside the same Prisma database transaction where applicable.
7. **Error Envelope:** All exceptions normalize to `{ statusCode, code, message, requestId, timestamp, details? }`. Internal 500 errors return generic messages and never expose stack traces or SQL queries.
