# ADR-0004: Web First, Android Later

- **Status:** Accepted
- **Date:** 2026-11-29
- **Source:** Source of Truth v1.1 (Section 0 & Section 9)

## Context

The client wants a web application first and an Android app (React Native + Expo) after web workflows and backend contracts are validated.

## Decision

Do not scaffold `apps/mobile` during Phase 1 or MVP web phases. Finalize domain rules, REST contracts (`/api/v1`), and OpenAPI documentation via web delivery first; introduce Android in Phase 10.

## Consequences

- Faster time to validated production web release with zero mobile maintenance drag during discovery/iteration.
- API authentication supports both browser `HttpOnly` cookies and future bearer session tokens cleanly.
