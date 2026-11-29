# ADR-0005: Manual Bank Reconciliation Before Provider Integration

- **Status:** Accepted
- **Date:** 2026-11-29
- **Source:** Source of Truth v1.1 (Section 6)

## Context

The client desires both bank statement import and read-only bank connectivity, with manual owner verification. Bank provider selection, Account Aggregator consent flow, cost, and legal review are still open.

## Decision

Stage bank reconciliation into Phase 7 (statement upload, normalization, deduplication, advisory match suggestions, manual owner confirmation) and Phase 8 (regulated read-only provider integration after feasibility sign-off). Never scrape bank websites or store banking passwords/OTPs/PINs.

## Consequences

- Zero premature dependency on an unapproved banking aggregator.
- An imported bank credit/debit never automatically becomes a confirmed customer receipt or expense without owner approval.
