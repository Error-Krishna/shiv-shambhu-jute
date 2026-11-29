# Phase 10 Android Implementation Plan (React Native + Expo)

- **Last Updated:** 2026-11-29
- **Status:** Architecture & Execution Plan Ready (Implementation deferred until web product UAT & live deployment stabilize per `ADR-0004`)

## 1. Strategic Approach

The backend NestJS modular monolith (`apps/api`, `/api/v1`) and shared contracts (`packages/contracts`) were deliberately designed API-first so Android consumes the exact same authoritative financial calculations, idempotency guards, RBAC checks, and audit trail without duplicating business logic on the device.

## 2. Authentication & Mobile Security

- **Bearer Session Flow:** The existing `AuthGuard` and `POST /api/v1/auth/login` already support Bearer tokens alongside browser cookies (`accessToken` returned by login / stored securely in Android Keystore via `expo-secure-store`, NEVER `AsyncStorage`).
- **Session Revocation:** Reuse `GET /api/v1/auth/sessions` and `DELETE /api/v1/auth/sessions/:id` so lost phones can be revoked immediately from web or another device.
- **Transport Security:** Enforce HTTPS + TLS 1.2+ with certificate validation; disable cleartext HTTP traffic in Android `network_security_config.xml`.
- **Biometric Unlock (Optional UX Layer):** Gate local access to stored Bearer session token behind `expo-local-authentication` (never bypassing backend session expiry).
- **Financial Privacy:** No local SQLite caching of sensitive bank statements or unmasked customer ledgers beyond encrypted volatile memory. Never request or store banking passwords, PINs, or OTPs.

## 3. Recommended Expo Project Structure (`apps/mobile`)

- Consume `@jute/contracts` TypeScript DTOs directly inside pnpm workspace (`apps/mobile`).
- Typed fetch client attaching:
  - `Authorization: Bearer <keystore_token>`
  - `x-request-id: <uuid>` for tracing across mobile logs and API logs
  - `Idempotency-Key: <uuid>` on every `POST` (`purchases/:id/post`, `sales/:id/post`, `payments`, `expenses/:id/post`, `expenses/:id/payments`) so flaky factory Wi-Fi retries never create duplicate invoices or double payments.
- INR formatting via Intl (`en-IN`) matching web; all monetary inputs sent as decimal strings and calculated server-side (`/purchases/preview`, `/sales/preview`).

## 4. Screen Roadmap

1. **Auth & Security:** Sign In, Password Reset, Biometric Unlock, Active Sessions Management.
2. **Owner Dashboard (`/reports/dashboard`):** KPIs, receivables/payables alerts, net-profit-unavailable disclaimer, period picker.
3. **Quick Sales & PDF Sharing:** Customer picker, draft/post sales invoice, native PDF download (`GET /api/v1/sales/:id/pdf`) -> `expo-sharing` to share directly to WhatsApp/email.
4. **Quick Purchases & Payments:** Record supplier bills, collect customer receipts, clear/bounce pending cheques.
5. **Expenses + Camera Receipt Upload:** Capture paper receipt photo/PDF -> compress `<= 5MB` -> upload to `POST /api/v1/expenses/:id/attachment`.
6. **Bank Reconciliation Review:** Review advisory suggestions (`MATCH_SUGGESTED`) and confirm/reject (`POST /api/v1/bank/transactions/:id/confirm` or `/reject`).

## 5. Verification Plan When Phase 10 Starts

- Jest/React Native Testing Library tests for mobile screens and Keystore token wrapper.
- Detox or Maestro E2E flows on Android Emulator connected to staging `/api/v1`.
- Zero inventory/warehouse screens, zero payment-initiation actions.
