# Jute Manufacturing Business Management System

Production-grade modular monolith for managing jute manufacturing/trading operations: parties, purchases, sales, payments, expenses (conditional), reporting, and staged bank reconciliation.

> **Canonical Specification:** [PRODUCT_SOURCE_OF_TRUTH.md](./docs/product/PRODUCT_SOURCE_OF_TRUTH.md) (v1.1)

## Architecture

- `apps/web` — Next.js App Router + TypeScript frontend
- `apps/api` — NestJS + TypeScript REST API (`/api/v1`, OpenAPI/Swagger) + Prisma + PostgreSQL
- `packages/config` — Shared TypeScript and ESLint configuration
- `packages/contracts` — Shared API response/error envelope and contract types
- `docs/` — Product Source of Truth, Architecture, ADRs, Security Baseline, Threat Model, Runbooks, Progress

## Quick Start

See [LOCAL_DEVELOPMENT.md](./docs/runbooks/LOCAL_DEVELOPMENT.md) for full setup, PostgreSQL migrations, owner provisioning, and testing commands.
