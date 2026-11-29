# Core Business & Foundation Workflows

- **Baseline:** Source of Truth v1.1
- **Last Updated:** 2026-11-29

---

## 1. Phase 1 Foundation Workflows

### 1.1 Owner Provisioning (Zero Default Credentials)

1. Fresh database contains `0` `OwnerAccount` records.
2. Operator provisions the initial owner account via:
   - CLI (`pnpm --filter @jute/api owner:provision`), OR
   - One-time `POST /api/v1/auth/bootstrap` with `x-bootstrap-token` matching `OWNER_BOOTSTRAP_TOKEN`.
3. Password is validated against policy (>= 12 chars, mixed character classes) and hashed using Argon2id.
4. `AuditEvent` (`AUTH_OWNER_PROVISIONED`) is written atomically in the same DB transaction.
5. Any subsequent bootstrap attempt fails with `409 Conflict` (or `403`/`404` when bootstrap is disabled).

### 1.2 Owner Login, Session & Revocation

1. Owner submits email + password to `POST /api/v1/auth/login` (throttled per IP + email).
2. On invalid password: `failedLoginAttempts` increments atomically; after threshold (5 attempts), account locks for lockout window (15 minutes) and logs `AUTH_LOGIN_FAILED` / `AUTH_ACCOUNT_LOCKED`.
3. On valid password: `failedLoginAttempts` resets, `AuthSession` row is created with SHA-256 token hash, `HttpOnly`/`SameSite=Lax` cookie is set, and `AUTH_LOGIN_SUCCESS` audit event is recorded.
4. `POST /api/v1/auth/logout` revokes the current `AuthSession` (`revokedAt = now()`) and clears the cookie.
5. `POST /api/v1/auth/sessions/revoke-all` revokes all active sessions for the owner and logs `AUTH_SESSIONS_REVOKED`.

### 1.3 Safe Password Recovery

1. Request (`POST /api/v1/auth/password-reset/request`) generates a cryptographically random 32-byte token, stores only its SHA-256 hash in `PasswordResetToken` with 15-minute expiry, and dispatches through `PasswordResetNotifier`. Never returns the token in HTTP response.
2. Confirm (`POST /api/v1/auth/password-reset/confirm`) validates unused unexpired token hash, hashes new password with Argon2id, marks token used, revokes all active `AuthSession` rows, and records `AUTH_PASSWORD_RESET` in the same DB transaction.

---

## 2. Planned Business Workflows (Phases 2–7 — Not Implemented in Phase 1)

### 2.1 Purchase Workflow (Phase 3)

1. Find existing supplier or create one (duplicate warnings on normalized name, phone, GSTIN).
2. Create `DRAFT` purchase with supplier invoice/reference, date, line items, units, qty, rate, approved tax/discount/charges.
3. Server calculates line totals, taxes (only after accountant/client approval), and document total.
4. Owner reviews preview and posts (`POST /api/v1/purchases/:id/post`) with idempotency key. Posting locks the document and writes `AuditEvent`.
5. Record supplier payments (`Payment`) and allocate (`PaymentAllocation`) to posted purchases.

### 2.2 Sales Workflow (Phase 4)

1. Find/create buyer.
2. Create `DRAFT` sale with line items and approved GST fields.
3. Server computes totals; owner previews and posts.
4. Record customer receipts and allocate to posted sales.
5. Printable invoice PDF output only after layout & statutory fields are approved.

### 2.3 Derived Payment Status Rules (Phases 3–4)

- `UNPAID`: Posted total > 0 and settled allocated = 0.
- `PARTIALLY_PAID`: 0 < settled allocated < posted total.
- `PAID`: Settled allocated == posted total (to defined currency precision).
- `OVERPAID`: Only if client approves excess advance/credit policy.
- `CANCELLED` / `REVERSED`: Explicit traceable correction workflow only.

### 2.4 Staged Bank Reconciliation (Phases 7–8)

1. Import approved statement format (CSV/XLSX after sample review); store original privately.
2. Normalize rows (`IMPORTED`), deduplicate via provider TX ID or deterministic fingerprint (`DUPLICATE`).
3. Generate advisory suggestions (`MATCH_SUGGESTED`) using amount, date window, UTR/reference, counterparty text.
4. Owner manually confirms (`CONFIRMED`) or rejects (`REJECTED`) matches; confirmation links bank transaction to a business `Payment` and writes `AuditEvent`.
