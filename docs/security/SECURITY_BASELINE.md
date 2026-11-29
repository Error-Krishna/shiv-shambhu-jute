# Security Baseline

- **Baseline:** Source of Truth v1.1 (Section 7)
- **Last Updated:** 2026-11-29

---

## 1. Mandatory Security Controls (Phase 1+)

1. **Password Security:**
   - Hashing via **Argon2id** (`memoryCost: 65536`, `timeCost: 3`, `parallelism: 4`).
   - Minimum password length: 12 characters, enforcing uppercase, lowercase, digit, and symbol variety.
   - Zero default or seeded production passwords.
2. **Session & Cookie Security:**
   - Cryptographically random 32-byte opaque session tokens; only SHA-256 digests stored in `auth_sessions`.
   - Browser sessions use `HttpOnly`, `SameSite=Lax`, `Path=/`, and `Secure` (enabled in production/HTTPS).
   - `POST`, `PUT`, `PATCH`, `DELETE` requests authenticated via cookies verify `Origin` (or `Referer`) against `CORS_ORIGINS` to mitigate CSRF.
   - Server-side session revocation (`logout`, `revoke-all`, password reset, account deactivation).
3. **Authorization:**
   - Global/route-level `AuthGuard` + `PermissionsGuard` (`@RequirePermissions(...)`) enforced server-side on every protected endpoint.
   - Deny by default (`@Public()` required for health, login, bootstrap, password-reset request/confirm).
4. **Transport & HTTP Hardening:**
   - `helmet()` security headers enabled.
   - Strict `CORS_ORIGINS` allowlist (no wildcard `*` with `credentials: true`).
   - Global rate limiting (`@nestjs/throttler`) plus stricter throttling on `/auth/login`, `/auth/bootstrap`, `/auth/password-reset/*`.
   - Account lockout after 5 consecutive failed logins for 15 minutes.
5. **Input Validation & Injection Prevention:**
   - Global `ValidationPipe` (`whitelist: true`, `forbidNonWhitelisted: true`, `transform: true`).
   - Parameterized Prisma queries only; zero string-interpolated SQL.
6. **Observability & Log Redaction:**
   - Every HTTP request carries `x-request-id`.
   - Structured Pino logs redact `password`, `newPassword`, `currentPassword`, `passwordHash`, `token`, `resetToken`, `bootstrapToken`, `authorization`, `cookie`, `secret`, `otp`, `pin`, `accountNumber`.
   - Error responses return normalized JSON envelopes without stack traces, SQL errors, or internal file paths.
7. **Secrets & Environment Management:**
   - `.env` files are gitignored and never committed.
   - `.env.example` contains only safe placeholder values.
   - Startup fails fast on missing or weak secrets (`SESSION_SECRET` / `COOKIE_SECRET` min length checks).
8. **Banking Prohibition:**
   - Never collect, transmit, or store internet banking passwords, OTPs, PINs, card details, or scraped sessions.
9. **Honesty Limitation:**
   - No software can claim to be unhackable or error-free. Controls focus on prevention, detection, auditability, and recovery.
