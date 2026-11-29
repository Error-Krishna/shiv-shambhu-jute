# ADR-0011: Payment Allocation, Cheque Clearing, Overpayment Credits & Reversals

- **Status:** Accepted
- **Date:** 2026-11-29

## Context

Payments and customer receipts may settle multiple invoices partially or fully, arrive via cheque (requiring clearing before counting as settled), exceed invoice balances (advances/credits), or require reversal/refund.

## Decision

- Model `payments` separately from `payment_allocations` (`purchase_id` XOR `sale_id`).
- Payments with `mode = CHEQUE` default to `verificationStatus = PENDING_CLEARING`; only `VERIFIED` payments settle invoice balances. Clearing or bouncing is an explicit owner action with audit history.
- Enforce inside PostgreSQL transactions (with row-level locks on `Payment` and target invoice) that active allocations never exceed `payment.amount` and settled allocations never exceed `invoice.totalAmount`.
- Any unallocated balance remains explicitly visible as `unallocatedBalance` (party credit/advance).
- Reversals and bounced cheques transition statuses and release/reverse allocations atomically without hard-deleting posted rows.
