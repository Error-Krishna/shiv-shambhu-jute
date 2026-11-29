# ADR-0008: Single-Owner Provisioning, Session Auth, and Extensible Permission Guard

- **Status:** Accepted
- **Date:** 2026-11-29
- **Source:** Source of Truth v1.1 (Section 0, Section 7, Section 13)

## Context

MVP requires a single owner account without seeded production default passwords, while keeping authorization extensible for future delegated employee accounts. No SMTP/email vendor is confirmed yet in Phase 1.

## Decision

1. **Password Hashing:** Use Argon2id (`argon2` library) with strong memory/time parameters and enforce minimum password policy at API/CLI boundaries.
2. **Owner Provisioning (Zero Default Credentials):** Support initial single-owner provisioning exclusively when zero owner accounts exist, via:
   - CLI bootstrap script (`pnpm --filter @jute/api owner:provision`) reading explicit operator-supplied parameters/environment, and/or
   - One-time `/api/v1/auth/bootstrap` endpoint that is **disabled by default** and active only when `OWNER_BOOTSTRAP_TOKEN` (minimum 32 chars) is configured and `COUNT(OwnerAccount) == 0`, validated with timing-safe comparison.
3. **Session Management:** Store opaque high-entropy session tokens hashed with SHA-256 in PostgreSQL `AuthSession` records (`expiresAt`, `revokedAt`). Issue `HttpOnly`, `SameSite=Lax`, `Secure` (when HTTPS/prod) cookies for web browsers, and allow `Authorization: Bearer <token>` for API/future mobile clients. Enforce `Origin` allowlist checks on cookie-authenticated mutations for CSRF protection.
4. **Account Recovery:** Store single-use SHA-256-hashed `PasswordResetToken` records with 15-minute expiry; confirming a reset revokes all active `AuthSession` records. Delivery uses a pluggable `PasswordResetNotifier` port (CLI/log-safe out-of-band token issuance in dev/operator CLI; SMTP/cloud email adapter when configured in production). Raw reset tokens are never returned in HTTP responses or production logs.
5. **Extensible Authorization:** Protect all non-public endpoints with `AuthGuard` + `PermissionsGuard` (`@RequirePermissions(...)`). Owner accounts hold `isOwner = true` (or wildcard owner grant), allowing future `DelegatedRole`/`Permission` assignments without changing controller contracts.

## Consequences

- Zero hardcoded or seeded default passwords exist anywhere in code or migrations.
- Instant session revocation (logout, logout-all, password reset, account lock/deactivation) works server-side.
- Future delegated RBAC (if approved post-MVP) can attach cleanly to the existing guard infrastructure.
