# Data Dictionary

- **Database:** PostgreSQL
- **ORM:** Prisma
- **Baseline:** Source of Truth v1.1
- **Last Updated:** 2026-11-29

---

## 1. Phase 1 Foundation Entities (Implemented in Phase 1)

### `owner_accounts` (`OwnerAccount`)

| Column                  | Type           | Constraints                             | Purpose                                                     |
| :---------------------- | :------------- | :-------------------------------------- | :---------------------------------------------------------- |
| `id`                    | `UUID`         | PK, default `gen_random_uuid()`         | Unique owner account identifier                             |
| `email`                 | `VARCHAR(320)` | NOT NULL, UNIQUE (lowercase normalized) | Login email                                                 |
| `full_name`             | `VARCHAR(150)` | NOT NULL                                | Display name                                                |
| `business_name`         | `VARCHAR(200)` | NULL                                    | Optional business display label (full GST details deferred) |
| `password_hash`         | `TEXT`         | NOT NULL                                | Argon2id hash; never exposed in API responses or logs       |
| `is_owner`              | `BOOLEAN`      | NOT NULL, default `true`                | Canonical owner privilege flag for extensible guard         |
| `is_active`             | `BOOLEAN`      | NOT NULL, default `true`                | Soft disable guard                                          |
| `failed_login_attempts` | `INTEGER`      | NOT NULL, default `0`, CHECK `>= 0`     | Brute-force lockout counter                                 |
| `locked_until`          | `TIMESTAMPTZ`  | NULL                                    | Account temporary lockout expiry (UTC)                      |
| `last_login_at`         | `TIMESTAMPTZ`  | NULL                                    | Last successful login timestamp (UTC)                       |
| `created_at`            | `TIMESTAMPTZ`  | NOT NULL, default `now()`               | Record creation timestamp (UTC)                             |
| `updated_at`            | `TIMESTAMPTZ`  | NOT NULL                                | Record update timestamp (UTC)                               |

### `auth_sessions` (`AuthSession`)

| Column       | Type           | Constraints                                 | Purpose                                    |
| :----------- | :------------- | :------------------------------------------ | :----------------------------------------- |
| `id`         | `UUID`         | PK                                          | Session identifier                         |
| `account_id` | `UUID`         | FK -> `owner_accounts.id` ON DELETE CASCADE | Owning account                             |
| `token_hash` | `CHAR(64)`     | NOT NULL, UNIQUE                            | SHA-256 hex digest of opaque session token |
| `user_agent` | `VARCHAR(512)` | NULL                                        | Client user agent (truncated, sanitized)   |
| `ip_address` | `VARCHAR(64)`  | NULL                                        | Client IP address                          |
| `expires_at` | `TIMESTAMPTZ`  | NOT NULL                                    | Absolute session expiry (UTC)              |
| `revoked_at` | `TIMESTAMPTZ`  | NULL                                        | Explicit revocation timestamp (UTC)        |
| `created_at` | `TIMESTAMPTZ`  | NOT NULL, default `now()`                   | Creation timestamp (UTC)                   |

### `password_reset_tokens` (`PasswordResetToken`)

| Column       | Type          | Constraints                                 | Purpose                                         |
| :----------- | :------------ | :------------------------------------------ | :---------------------------------------------- |
| `id`         | `UUID`        | PK                                          | Reset token record ID                           |
| `account_id` | `UUID`        | FK -> `owner_accounts.id` ON DELETE CASCADE | Target account                                  |
| `token_hash` | `CHAR(64)`    | NOT NULL, UNIQUE                            | SHA-256 hex digest of single-use recovery token |
| `expires_at` | `TIMESTAMPTZ` | NOT NULL                                    | Token expiry (UTC, 15 min)                      |
| `used_at`    | `TIMESTAMPTZ` | NULL                                        | Consumption timestamp (UTC)                     |
| `created_at` | `TIMESTAMPTZ` | NOT NULL, default `now()`                   | Creation timestamp (UTC)                        |

### `audit_events` (`AuditEvent`)

| Column        | Type           | Constraints                                        | Purpose                                                                 |
| :------------ | :------------- | :------------------------------------------------- | :---------------------------------------------------------------------- |
| `id`          | `UUID`         | PK                                                 | Audit record ID                                                         |
| `actor_id`    | `UUID`         | NULL, FK -> `owner_accounts.id` ON DELETE SET NULL | Acting user/owner ID (null for anonymous/system)                        |
| `actor_type`  | `VARCHAR(32)`  | NOT NULL                                           | `OWNER`, `SYSTEM`, `ANONYMOUS`                                          |
| `action`      | `VARCHAR(100)` | NOT NULL                                           | e.g. `AUTH_LOGIN_SUCCESS`, `AUTH_LOGIN_FAILED`, `OWNER_PROFILE_UPDATED` |
| `entity_type` | `VARCHAR(100)` | NOT NULL                                           | Target entity name                                                      |
| `entity_id`   | `VARCHAR(100)` | NULL                                               | Target entity identifier                                                |
| `request_id`  | `VARCHAR(100)` | NULL                                               | Correlation `x-request-id`                                              |
| `ip_address`  | `VARCHAR(64)`  | NULL                                               | Caller IP                                                               |
| `metadata`    | `JSONB`        | NOT NULL, default `{}`                             | Redacted safe summary/diff (never passwords/tokens)                     |
| `reason`      | `VARCHAR(500)` | NULL                                               | Optional human/system reason                                            |
| `created_at`  | `TIMESTAMPTZ`  | NOT NULL, default `now()`                          | Event timestamp (UTC)                                                   |

---

## 2. Planned Business Entities (Phases 2–7 — Not Created in Phase 1)

- `Party` (Phase 2)
- `ProductOrService` (Phase 2)
- `Purchase` / `PurchaseLine` (Phase 3)
- `Sale` / `SaleLine` (Phase 4)
- `Payment` / `PaymentAllocation` (Phases 3–4)
- `Expense` (Phase 5, conditional)
- `BankAccount` / `BankTransaction` / `BankMatch` (Phases 7–8)

> **Excluded:** `InventoryMovement`, `Warehouse`, `StockBalance`, `WorkOrder`, `BOM`, `ProductionBatch` are excluded from MVP.
