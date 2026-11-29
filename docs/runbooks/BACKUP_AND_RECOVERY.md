# Backup and Recovery Runbook

- **Last Updated:** 2026-11-29
- **Status:** Verified via local PostgreSQL restore drill (production managed PITR target still requires cloud/hosting confirmation before go-live)

## Policy

- Production PostgreSQL must run with automated encrypted daily snapshots and Point-in-Time Recovery (PITR) enabled.
- Development and staging databases must NEVER contain unredacted production customer/financial data.
- Private filesystem storage (`PRIVATE_STORAGE_DIR`, containing expense receipts and imported bank statement files) must be included alongside PostgreSQL backups.
- Before every production release or major migration, perform a restore drill into an isolated PostgreSQL instance.

## Backup / Restore Commands

```bash
# Logical dump (local Docker PostgreSQL)
docker exec jute-postgres pg_dump -U jute -Fc -d jute_dev -f /tmp/backup.dump
docker cp jute-postgres:/tmp/backup.dump ./backup.dump

# Restore into clean verification database
docker exec jute-postgres psql -U jute -d postgres -c "CREATE DATABASE jute_restore_drill OWNER jute;"
docker cp ./backup.dump jute-postgres:/tmp/backup.dump
docker exec jute-postgres pg_restore -U jute -d jute_restore_drill --no-owner --no-privileges /tmp/backup.dump
```

## Recorded Restore Drill (2026-11-29)

- **Target Tested:** `postgres:16-alpine` container (`jute-postgres`), source DB `jute_test` populated by full-stack E2E workflow
- **Procedure Executed:**
  1. `pg_dump -U jute -Fc -d jute_test -f /tmp/jute_drill.dump`
  2. Created clean database `jute_restore_drill`
  3. Restored via `pg_restore -U jute -d jute_restore_drill --no-owner --no-privileges /tmp/jute_drill.dump`
  4. Verified restored relational tables (`sales_cnt=1`, `purchases_cnt=1`, `payments_cnt=1`, `expenses_cnt=1`, `bank_tx_cnt=1`)
  5. Dropped `jute_restore_drill` and removed temporary dump
- **Outcome:** Exit code `0`, zero restore errors, 100% row count match.
