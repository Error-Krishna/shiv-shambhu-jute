# ADR-0003: Modular Monolith API Architecture

- **Status:** Accepted
- **Date:** 2026-11-29
- **Source:** Source of Truth v1.1 (Section 2)

## Context

Microservices introduce distributed failure modes, eventual consistency complexity across financial ledgers, and operational overhead unsuitable for a single-business manufacturing management MVP.

## Decision

Structure `apps/api` as a modular monolith with clear NestJS domain modules (`auth`, `owner-profile`, `audit`, `health`, and future `parties`, `catalog`, `purchases`, `sales`, `payments`, `expenses`, `bank-reconciliation`, `reports`) deployed as one API process.

## Consequences

- Cross-module operations (e.g., posting + audit write) execute within a single local ACID database transaction.
- Simpler CI/CD, deployment, monitoring, and debugging.
- Split into separate services only if proven scaling, isolation, or team boundaries require it.
