# Implementation Roadmap

- **Canonical Spec:** [PRODUCT_SOURCE_OF_TRUTH.md](../product/PRODUCT_SOURCE_OF_TRUTH.md) (v1.1)
- **Last Updated:** 2026-11-29

| Phase | Scope | Status | Notes / Blockers |
| :--- | :--- | :--- | :--- |
| **0. Discovery & Repo Analysis** | Read v1.0/v1.1, inspect repo, resolve doc conflicts, establish repo docs | **Completed** | Open business questions (Section 6 of Source of Truth) documented for Phases 2–8; GitHub remote URL pending user confirmation. |
| **1. Engineering Foundation** | pnpm monorepo, Next.js, NestJS, PostgreSQL/Prisma, env validation, logging, request IDs, error handling, health/readiness, OpenAPI, owner auth & provisioning, audit foundation, CI, TDD tests | **In Progress** | Local Docker PostgreSQL & GitHub remote verification in progress. |
| **2. Parties & Catalogue** | Supplier/customer master records, duplicate detection, item/service catalogue, units | **Pending Phase 1 Gate** | Blocked until Phase 1 sign-off + Section 6B units clarification. |
| **3. Purchases & Payables** | Purchase drafts/posting, approved GST breakdown, payments & allocations | **Pending** | Blocked on Section 6A/6B/6C rules. |
| **4. Sales & Receivables** | Sales drafts/posting, approved GST invoice layout/PDF, receipts & allocations | **Pending** | Blocked on Section 6A/6B/6C rules. |
| **5. Expenses (Conditional)** | Expense tracking & categories | **Conditional / Pending** | Blocked on Section 6C #4–5 client confirmation. |
| **6. Dashboard & Reports** | Sales, purchases, receivables, payables, cash/bank movement, drill-downs | **Pending** | Depends on Phases 3–4. |
| **7. Bank Reconciliation** | Statement import (CSV/XLSX), dedupe, suggested matching, owner confirmation | **Pending** | Blocked on sample statements (Section 6D). |
| **8. Read-only Bank Connection** | Regulated provider / AA consent integration | **Pending** | Blocked on bank/provider/cost/legal feasibility. |
| **9. Production Hardening** | Security review, backup/restore drill, monitoring, UAT, deployment | **Pending** | Blocked on hosting/domain confirmation. |
| **10. Android Application** | React Native + Expo mobile client | **Deferred** | Starts only after web product & API stabilize. |
