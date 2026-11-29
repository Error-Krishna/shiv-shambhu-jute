# ADR-0010: Atomic Financial-Year Sales Invoice Numbering

- **Status:** Accepted
- **Date:** 2026-11-29

## Context

Sales invoices require unique, sequential, non-reusable numbers tied to the configurable Indian financial year (April–March default). Drafts may be deleted or abandoned, and concurrent posting requests must never collide.

## Decision

- Assign `invoiceNumber` ONLY when transitioning a `Sale` from `DRAFT` to `POSTED` (never on draft creation).
- Lock/increment an `invoice_sequences` row keyed by `(seriesKey, financialYear)` inside the same PostgreSQL transaction (`INSERT ... ON CONFLICT DO UPDATE` / row lock) that posts the invoice.
- Format as `{prefix}/{FY}/{paddedSeq}` (e.g. `SSJ/2026-27/0001`), configurable in `business_settings`.
- Cancelled invoices preserve their issued number permanently and are never reused. Externally issued invoices are recorded via `entryMode = EXTERNAL_RECORD` with their external reference number.
