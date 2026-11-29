# Backup and Recovery Runbook (Baseline)

- **Last Updated:** 2026-11-29
- **Status:** Phase 1 baseline (cloud managed backup targets & RPO/RTO to be confirmed with client before Phase 9)

## Policy

- Production PostgreSQL must run with automated encrypted daily snapshots and Point-in-Time Recovery (PITR) enabled.
- Development and staging databases must NEVER contain unredacted production customer/financial data.
- Before production launch (Phase 9), perform and document a full restore drill into an isolated staging PostgreSQL instance.

## Local Backup / Restore Verification Commands

```bash
# Logical dump (local Docker PostgreSQL)
docker exec jute-postgres pg_dump -U jute -Fc jute_dev > backup.dump

# Restore into clean database
docker exec -i jute-postgres pg_restore -U jute -d jute_restore_test < backup.dump
```
