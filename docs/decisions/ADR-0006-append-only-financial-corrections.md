# ADR-0006: Append-Only Financial Correction Model

- **Status:** Accepted
- **Date:** 2026-11-29
- **Source:** Source of Truth v1.1 (Section 3 & Section 10)

## Context

Silent editing or hard deletion of posted invoices, payments, or bank transactions compromises auditability and breaks financial reconciliation.

## Decision

Separate `DRAFT` and `POSTED` document states. Drafts may be edited or discarded; once posted, financial records are immutable against silent edits/deletes. Corrections must use explicit reversal, cancellation, credit-note, or debit-note workflows with recorded reasons and `AuditEvent` entries.

## Consequences

- Full historical traceability for the owner and accountant.
- Derived payment status and outstanding balances remain auditable against posted allocations.
