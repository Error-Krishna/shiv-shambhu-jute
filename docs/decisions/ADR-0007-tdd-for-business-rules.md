# ADR-0007: Test-Driven Development for Business Rules & Invariants

- **Status:** Accepted
- **Date:** 2026-11-29
- **Source:** Source of Truth v1.1 (Section 10)

## Context

Financial software errors (rounding drift, over-allocation, negative balances, unauthorized access, duplicate retries) cause real monetary loss and corrupt records.

## Decision

Enforce strict TDD for every business rule and security boundary: write failing tests first, implement the minimal correct logic, refactor, and run unit, real-PostgreSQL integration, API contract, security, and E2E suites.

## Consequences

- Critical invariants (derived statuses, allocation caps, transaction rollbacks, idempotency, auth/IDOR guards) are verified continuously in CI against real PostgreSQL.
