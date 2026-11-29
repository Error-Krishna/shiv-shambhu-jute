# ADR-0009: Decimal-Safe Financial Arithmetic & Configurable Tax Master

- **Status:** Accepted
- **Date:** 2026-11-29

## Context

Financial calculations in JavaScript using IEEE-754 `number` suffer from binary floating-point rounding drift. Furthermore, GST rates and tax-inclusive vs. tax-exclusive pricing must remain configurable by the owner/accountant rather than hardcoded.

## Decision

- Perform all authoritative line, tax, discount, charge, allocation, and balance calculations on the NestJS backend using `decimal.js` configured with `Decimal.ROUND_HALF_UP`.
- Persist monetary values in PostgreSQL `DECIMAL(14,2)` and quantities in `DECIMAL(14,4)`, serialized across JSON boundaries as decimal strings.
- Store tax rates in an auditable `tax_rates` master table (`isApprovedByAccountant` flag) and business GSTIN/state/pricing mode in `business_settings`.
- Split CGST and SGST from total tax such that `cgst + sgst === totalTax` (assigning any 1-paisa odd remainder deterministically to keep tax totals exact).
- Freeze computed rates, tax amounts, and totals on posted documents so future settings changes never silently alter historical invoices.
