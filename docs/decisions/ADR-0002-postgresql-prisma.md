# ADR-0002: PostgreSQL + Prisma ORM

- **Status:** Accepted
- **Date:** 2026-11-29
- **Source:** Source of Truth v1.1 (Section 2 & Section 3)

## Context

The application manages relational financial records (parties, invoices, line items, payments, allocations, bank transactions, audit trails) requiring ACID transactions, strict foreign keys, check constraints, and decimal precision.

## Decision

Use PostgreSQL as the primary database with Prisma ORM for typed access and forward-only versioned SQL migrations. Supplement Prisma migrations with raw SQL constraints (e.g., `CHECK` constraints, partial unique indexes) where Prisma schema syntax is insufficient.

## Consequences

- Financial postings and audit events commit atomically in PostgreSQL transactions.
- Monetary and fractional quantity fields use PostgreSQL `NUMERIC/DECIMAL`, never floating-point types.
- Revisit only with demonstrated evidence of a different data workload.
