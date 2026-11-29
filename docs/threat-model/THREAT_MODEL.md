# Threat Model (Phase 1 Baseline)

- **Last Updated:** 2026-11-29

| Threat | Vector | Mitigation Implemented / Planned | Verification |
| :--- | :--- | :--- | :--- |
| **Credential Stuffing / Brute Force** | Repeated requests to `/auth/login` | IP/route throttling (`ThrottlerGuard`) + persistent `failed_login_attempts` & `locked_until` lockout + Argon2id slow hash + `AUTH_LOGIN_FAILED` audit log | Security test: rapid invalid logins trigger `429` / lockout |
| **Unauthorized API Access / Privilege Escalation** | Calling protected endpoints without session or forging headers/roles | Server-side `AuthGuard` + `PermissionsGuard`; never trust client role headers | Security test: unauthenticated requests return `401`; forged headers ignored |
| **CSRF on Cookie Sessions** | Cross-site state-changing form/fetch | `SameSite=Lax` cookie + server-side `Origin` allowlist check on cookie-authenticated mutations | Security test: cross-origin `POST`/`PATCH` without allowed `Origin` returns `403` |
| **Session Hijacking / Stale Sessions** | Reuse of stolen cookie after logout or password change | SHA-256 hashed tokens in `auth_sessions`; `logout`, `revoke-all`, and password reset immediately set `revoked_at` | Security test: token used after logout/revoke returns `401` |
| **Bootstrap Takeover** | Attacker calling `/auth/bootstrap` in production | Endpoint disabled unless `OWNER_BOOTSTRAP_TOKEN` (>=32 chars) is explicitly set AND `COUNT(owner_accounts) == 0`; timing-safe token comparison | Integration & security test: wrong token -> `403`; second call -> `409`; unset env -> `404`/`403` |
| **IDOR (Insecure Direct Object Reference)** | Accessing another entity/session by UUID | All queries scoped to authenticated `accountId` / owner verification | Security test: invalid/foreign resource ID access denied |
| **Sensitive Data Leakage in Logs / Errors** | Stack traces, SQL, passwords, cookies logged or returned | Pino redaction paths + global `HttpExceptionFilter` stripping internal details | Security test: error envelope hides internals; log stream test confirms redaction |
| **SQL Injection** | Malicious payloads in query/body params | Prisma parameterized queries + DTO `ValidationPipe` (`forbidNonWhitelisted`) | API validation tests |
