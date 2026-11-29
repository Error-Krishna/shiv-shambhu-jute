# ADR-0012: Staged Bank Statement Import & Provider-Agnostic Read-Only Bank Abstraction

- **Status:** Accepted
- **Date:** 2026-11-29

## Context

Bank statements (CSV/XLSX) and future regulated Account Aggregator feeds must never bypass manual owner verification or expose banking credentials.

## Decision

- Validate uploaded CSV/XLSX statements, normalize rows, generate deterministic deduplication fingerprints (`providerTxId` or `SHA-256(account + date + direction + amount + reference + description)`), and require explicit preview + idempotent import confirmation.
- Propose advisory `bank_matches` against unlinked `payments` or `expenses`; only owner confirmation sets `CONFIRMED` and links `linkedBankTransactionId`.
- Define a provider-agnostic `BankConnectivityProvider` port with an Account Aggregator-ready adapter (`AccountAggregatorProvider`) that operates safely in explicit non-live sandbox mode until live FIU credentials and client consent are configured.
