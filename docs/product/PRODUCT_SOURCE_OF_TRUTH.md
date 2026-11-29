# Jute Manufacturing Business Management System — Product Source of Truth

- **Version:** 1.1 (Canonical Baseline)
- **Status:** Refined baseline incorporating initial client answers
- **Delivery:** Cloud-hosted web application first; Android application after web/API validation
- **Architecture:** Next.js App Router + NestJS + PostgreSQL + Prisma (Modular Monolith)
- **Last Updated:** 2026-11-29
- **Canonical PDF Snapshot:** [PRODUCT_SOURCE_OF_TRUTH.pdf](./PRODUCT_SOURCE_OF_TRUTH.pdf) (copied from `docs/Jute_Manufacturing_Management_System_Source_of_Truth_v1.1.pdf`)

> **Governance Rule:** This document is the canonical product and engineering baseline for implementation. Confirmed decisions are explicitly separated from unresolved client questions. Developers and agents must never invent or guess unresolved financial, GST, payment, expense, or bank-integration rules. Version 1.1 supersedes Version 1.0 (`docs/Jute_Manufacturing_Management_System_Source_of_Truth_v1.pdf`) wherever scope or decisions differ.

---

## 0. Confirmed Client Decisions & Version 1.0 -> 1.1 Conflict Resolution

| Topic         | Confirmed Answer (v1.1)                                                                                 | Change vs. v1.0                                                                                                   | Engineering Consequence                                                                                                                                                                    |
| :------------ | :------------------------------------------------------------------------------------------------------ | :---------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Inventory** | Only purchase and sales records; **no inventory tracking in MVP**.                                      | v1.0 included `inventory/` module, `InventoryMovement`, and Phase 5 inventory scope. v1.1 explicitly excludes it. | Do not build stock ledger, warehouse, stock valuation, WIP, BOM, or production consumption in MVP.                                                                                         |
| **GST**       | **Business is GST registered.**                                                                         | v1.0 marked GST out of scope until confirmed.                                                                     | Design purchase/sales documents for confirmed GST fields and tax calculations; clarify exact invoice/compliance rules before implementing tax logic.                                       |
| **Users**     | **Only owner initially.**                                                                               | v1.0 included `users/` and `roles-permissions/` administration in Phase 1. v1.1 scopes MVP to single owner.       | Single owner account for initial launch. Keep authorization architecture extensible (`@RequirePermissions`); do not expose user administration in MVP unless approved.                     |
| **Banking**   | **Both statement upload and read-only bank integration** are desired; **manual verification required**. | v1.0 treated automatic bank feed as fully open.                                                                   | Implement statement import and owner-verified reconciliation first (Phase 7). Read-only provider integration is a separately gated phase (Phase 8). Never auto-confirm a business payment. |
| **Hosting**   | **Cloud hosting preferred.**                                                                            | Confirmed in v1.1.                                                                                                | Use managed cloud infrastructure, managed PostgreSQL, private object storage, encrypted backups, staging and production environments.                                                      |
| **Platforms** | **Web first; Android after web product is finalized.**                                                  | Confirmed in v1.1.                                                                                                | NestJS REST API (`/api/v1`) is the shared backend contract; no mobile implementation in MVP.                                                                                               |

> **Scope Boundary:** The system records business transactions and cash movements; it is not automatically a complete accounting package, inventory ERP, GST filing system, or payment-initiation platform.

---

## 1. Product Vision and MVP Scope

Build a secure, reliable business management system for a jute-bag business that purchases raw materials from larger factories, processes them, and sells finished goods to shop owners. The MVP centralizes party records, purchase/sales documents, payment status, expenses (if approved), bank reconciliation, and management reporting.

### MVP Capabilities

- Supplier/customer master records with repeat-party search and duplicate warnings. A party may act as both supplier and customer.
- Purchase entry: supplier, document/reference number, date, line items, quantities, units, rates, discounts/charges/taxes where approved, total, payment terms, and notes.
- Sales entry: buyer, document/reference number, date, line items, quantities, units, rates, discounts/charges/taxes where approved, total, and notes.
- Record supplier payments and customer receipts, including partial and multiple payments. Show paid/received amount and outstanding balance.
- Derive payment status from posted payment allocations. Users must never manually type a status inconsistent with the payment ledger.
- Expense recording and income/expense reporting only after expense categories and accounting treatment are confirmed.
- Dashboard with sales, purchases, receivables, payables, receipts, payments, expenses, and bank reconciliation status. Avoid claiming formal net profit until costing rules are agreed.
- Owner-only login initially. Keep the system ready for future permission-based delegated users without exposing user administration in the MVP unless approved.
- Statement import and owner-reviewed matching. Read-only bank connectivity after provider and consent feasibility are confirmed.

### Explicitly Excluded from MVP

- Inventory quantities, stock valuation, warehouses, raw-material/WIP/finished-goods stock, production, wastage, and batch tracking.
- Payroll, attendance, machine/IoT integration, procurement automation, payment initiation, and automated bank transfers.
- GST filing, e-invoice/e-way bill submission, tax return preparation (unless explicitly added after discovery).
- Multi-company tenancy, multi-branch consolidation, offline-first mobile, AI forecasting, microservices.

---

## 2. Technology and Architecture Decisions

| Layer              | Decision                             | Reason                                                                                                     |
| :----------------- | :----------------------------------- | :--------------------------------------------------------------------------------------------------------- |
| **Web**            | Next.js App Router + TypeScript      | Responsive, maintainable web UI for first release.                                                         |
| **Backend**        | NestJS + TypeScript REST API         | Shared backend for web and future Android; centralized domain logic and authorization.                     |
| **Database**       | PostgreSQL                           | Relational financial records, ACID transactions, constraints, and reporting.                               |
| **ORM**            | Prisma                               | Typed database access and versioned migrations; raw SQL migrations when required for advanced constraints. |
| **Testing**        | Vitest/Jest + Supertest + Playwright | Unit, API/PostgreSQL integration, security, and end-to-end coverage.                                       |
| **API Contract**   | OpenAPI / Swagger (`/api/v1`)        | Documented, testable API contract for web and future Android.                                              |
| **Hosting**        | Managed cloud services               | Managed app runtime, managed PostgreSQL, private object storage, monitoring, and backups.                  |
| **Mobile (Later)** | React Native + Expo                  | Consumes the same versioned API after web workflows stabilize (Phase 10).                                  |

Use a **modular monolith**, not microservices. Keep domain modules separated in code (`apps/api/src/modules/*`) and deploy the API as a single service.

---

## 3. Core Domain Model & Financial Integrity

### Entities

- **OwnerAccount:** Single owner identity, login status, Argon2id password hash, lockout/security settings.
- **AuthSession / PasswordResetToken:** Revocable server-side sessions and single-use hashed recovery tokens.
- **Party:** Supplier/customer record, contact details, address, GSTIN where required; party type can be supplier, customer, or both.
- **ProductOrService:** Line-item catalogue for purchased materials and sold goods; no stock quantity tracking.
- **Purchase / PurchaseLine:** Supplier document, date, invoice reference, line descriptions, quantity, unit, rate, tax/discount/charge components, and totals.
- **Sale / SaleLine:** Buyer document, date, invoice reference, line descriptions, quantity, unit, rate, tax/discount/charge components, and totals.
- **Payment:** Actual money received or paid, date, mode, reference, amount, bank/cash account label, and evidence.
- **PaymentAllocation:** Allocation of payment to one or more invoices. Advances/unallocated amounts require a confirmed policy.
- **Expense:** Expense entry with category, payee, date, amount, payment method, and attachment (conditional on client approval).
- **BankAccount:** Masked account metadata and bank/provider identifiers; never bank login credentials.
- **BankTransaction:** Imported transaction with source, date, description, amount, direction, reference, deduplication fingerprint, and import state.
- **BankMatch:** Proposed match, reviewer decision, linked payment, decision reason, and audit metadata.
- **AuditEvent:** Actor, action, entity, entity ID, timestamp, request ID, safe change summary, and reason.

### Financial Integrity Requirements

1. Use PostgreSQL `NUMERIC/DECIMAL` for authoritative monetary and fractional quantity values. Never use binary floating-point for financial calculations.
2. Document currency (expected INR, confirm before Phase 3), precision, rounding mode, tax rounding, and tax-inclusive vs. tax-exclusive pricing before Phase 3.
3. Server computes line totals, tax, invoice totals, allocations, and balances. Never trust totals or statuses supplied by the browser.
4. Use database transactions for posting invoices, recording payment allocations, bank-match confirmation, and audit writes.
5. Use idempotency keys for retryable create/post/payment/import operations.
6. Posted financial records cannot be silently deleted or overwritten. Corrections require an approved cancellation/reversal/credit/debit-note workflow and reason.
7. Store invoice date as a date-only value; store event timestamps in UTC; display in `Asia/Kolkata` unless client confirms another business timezone.
8. Keep draft and posted states separate.

### Derived Payment Status Rules

- `UNPAID` / `PENDING`: Posted invoice total > 0 and settled allocated amount = 0.
- `PARTIALLY_PAID`: Settled allocated amount > 0 and less than invoice total.
- `PAID`: Settled allocated amount equals invoice total to the defined currency precision.
- `CREDIT` / `OVERPAID`: Receipt/payment exceeds invoice balance. Retain excess as explicitly modelled advance/credit/unallocated amount only after client approval.
- `REVERSED` / `CANCELLED`: Traceable correction workflow; preserve original document and linked audit trail.

---

## 4. Security & Operational Requirements

- Single owner authentication with Argon2id password hashing; never ship a default production password.
- Keep authorization design extensible (`@RequirePermissions`), enforcing authorization server-side on every endpoint.
- HttpOnly, SameSite cookies for browser sessions; CSRF origin validation for cookie-authenticated mutations; session revocation and safe password reset.
- HTTPS, Helmet security headers, strict CORS allowlist, rate limiting, login throttling/lockout, input validation/normalization, parameterized queries, IDOR protection.
- Redact tokens, passwords, full bank account numbers, and sensitive statement contents from logs.
- Never collect or store internet banking passwords, OTPs, PINs, card credentials, or screen-scraped sessions.
- Audit financial posting, payment allocation/reversal, bank match decisions, login/security events, and settings changes.
- Private object storage with short-lived signed URLs for statements and attachments.
- Encrypted backups, point-in-time recovery, and documented restore drills.

---

## 5. Development Phases and Release Gates

| Phase                            | Scope                                                                                                                    | Exit Gate                                                 |
| :------------------------------- | :----------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------- |
| **0. Discovery**                 | Resolve remaining GST, invoice, payment, expense, bank, cloud, and data migration questions; collect samples.            | Written MVP sign-off and sample calculations approved.    |
| **1. Foundation**                | Monorepo, CI, environments, PostgreSQL, Prisma, config validation, logging, health checks, owner auth, audit foundation. | Repeatable build/deploy; security and auth tests pass.    |
| **2. Parties & Catalogue**       | Supplier/customer records, search/deduplication, item/service catalogue, units.                                          | Client validates party and item setup.                    |
| **3. Purchases & Payables**      | Purchase drafts/posting, GST calculation (after approval), payment recording/allocation, supplier balances.              | Sample purchase and partial-payment cases reconcile.      |
| **4. Sales & Receivables**       | Sales drafts/posting, GST invoice fields/output (after approval), receipt allocation, buyer balances.                    | Sample sales and receipt cases reconcile.                 |
| **5. Expenses (Conditional)**    | Expense capture and categorization if client confirms categories and reports.                                            | Expense-to-payment workflow approved.                     |
| **6. Dashboard**                 | Sales, purchases, receivables, payables, receipts, payments, expenses, and drill-downs.                                  | All totals reconcile to source records.                   |
| **7. Bank Reconciliation**       | Statement import, dedupe, matching suggestions, owner confirmation, audit history.                                       | Client validates actual sample statements and exceptions. |
| **8. Read-only Bank Connection** | Provider discovery, consent, integration, sync monitoring, reconciliation mapping.                                       | Security/legal/provider review and end-to-end sign-off.   |
| **9. Production Hardening**      | UAT, security review, backup restore, monitoring, runbooks, training, production release.                                | Formal go-live checklist approved.                        |
| **10. Android**                  | React Native + Expo app using stable `/api/v1` API.                                                                      | Mobile security, contract, and UAT tests pass.            |

> **Gate Policy:** Do not move to the next phase automatically. Each phase ends with test evidence, demo, review, and explicit approval.

---

## 6. Unresolved Client Questions (Open — Do Not Guess)

### A. GST and Invoices (Required before Phase 3/4 tax & invoice output)

1. Which state is the business registered in, and what is the GSTIN / legal business name?
2. Does the client need the app to generate GST tax invoices, or only record invoices already issued elsewhere?
3. Are sales intra-state, inter-state, or both? Does the accountant define place-of-supply treatment?
4. Are HSN codes and GST rates maintained by the client/accountant? Who approves the master data?
5. Are CGST+SGST and IGST both needed? Any cess or special cases?
6. Are e-invoices, e-way bills, GST return reports, credit notes, debit notes, and purchase ITC reports required now or out of scope?
7. Are invoice numbers generated by this app, entered from an existing bill book, or imported from another system?
8. Does the client need printable PDF invoices with logo, bank details, terms and conditions, signature/stamp?

### B. Purchase/Sales Documents (Required before Phase 2/3/4)

1. Can a purchase/sale contain multiple line items?
2. What units are used (`piece`, `bundle`, `kg`, `roll`, `metre`, etc.)? Are unit conversions needed?
3. Can freight, loading, transport, packing, discounts, or other charges be added at document or line level?
4. Are returns, cancellations, debit/credit notes, and price adjustments required in MVP?
5. Can one invoice be settled by multiple payments? Can one payment settle multiple invoices?
6. Are advances paid/received before an invoice is created? How should they be applied?
7. Are due dates and credit terms needed? What does "pending" mean operationally?

### C. Payments and Expenses (Required before Phase 3/5)

1. Which modes are used: cash, UPI, NEFT, RTGS, IMPS, cheque, or other?
2. Should cheque payments remain pending until cleared?
3. Are customer/supplier overpayments and refunds possible? What should happen to excess amounts?
4. Does the client need expense tracking in the first release? Which expense categories?
5. Should expenses be linked to a bank transaction and/or supplier?
6. Does the client need cash-in-hand and multiple bank account balances, or only payment history?

### D. Bank Connection (Required before Phase 7/8)

1. Which bank(s) and account type(s) does the client use?
2. Which statement formats can the bank provide (CSV, XLSX, PDF, OFX, etc.)? Can anonymized samples be supplied?
3. How often should read-only transactions sync?
4. Is the client willing to complete a regulated provider/Account Aggregator consent process if available?
5. Should every imported transaction require manual review, or only suggested matches?
6. Can the client approve provider charges and integration costs?

### E. Users, Data, and Operation (Required before Phase 9 / Infrastructure decisions)

1. Confirm owner-only access is sufficient for initial launch (reconfirm before Phase 2/9).
2. Will existing purchase/sales history be imported (Excel, paper, Tally)?
3. How many years of historical records are needed?
4. Which language(s) are required (English, Hindi, Telugu, etc.)?
5. Does the factory internet connection remain reliable? Is offline data entry needed?
6. Does the client have a domain, preferred cloud provider, budget, and preferred hosting region?
7. Who will own support, user onboarding, password recovery, and data export?

---

## 7. Change Log

| Date       | Version | Summary                                                                                                | Reason                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| :--------- | :------ | :----------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-11-29 | 1.0     | Initial engineering baseline (`Jute_Manufacturing_Management_System_Source_of_Truth_v1.pdf`).          | Initial discovery baseline.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| 2026-11-29 | 1.1     | Refined baseline (`Jute_Manufacturing_Management_System_Source_of_Truth_v1.1.pdf`) ported to Markdown. | Incorporated initial client answers: excluded inventory in MVP, confirmed GST registration, single-owner initial launch, staged bank import + read-only provider, cloud hosting, web-first. Note: duplicate file `docs/Jute_Manufacturing_Management_System_Source_of_Truth_v1.1 (1).pdf` has identical SHA-256 hash to `v1.1.pdf`.                                                                                                                                                                                                                                                                                                                                                                      |
| 2026-11-29 | 1.2     | Approved product defaults & Phases 3–8 scope confirmation.                                             | Client approved: INR (`₹`) 2dp `HALF_UP`, GST-exclusive default + configurable inclusive, configurable Tax Rate Master (CGST+SGST / IGST), sequential FY invoice numbering (April–March default, atomic on post, never reused), downloadable PDF + WhatsApp share + external doc entry, multi-invoice allocations, manual cheque clearing & bounce reversal, explicit unallocated credits, Phase 5 Expenses, Phase 6 Dashboard/Reports (net profit unavailable without costing rules), Phase 7 CSV/XLSX Bank Import & manual review, Phase 8 provider-agnostic Account Aggregator abstraction. Legal GST compliance & live bank provider activation remain gated on accountant/client/provider sign-off. |
