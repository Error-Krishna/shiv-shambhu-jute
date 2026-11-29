# ADR-0001: Next.js Web + NestJS API Monorepo

- **Status:** Accepted
- **Date:** 2026-11-29
- **Source:** Source of Truth v1.1 (Section 2 & Section 16)

## Context

The business requires a cloud-hosted web application first, followed by an Android mobile application (React Native + Expo) after web workflows stabilize. Financial integrity, server-side authorization, and OpenAPI-documented contracts must live in one authoritative backend.

## Decision

Use a `pnpm` workspace monorepo containing:

- `apps/web`: Next.js App Router + TypeScript (presentation and operator UI only).
- `apps/api`: NestJS + TypeScript REST API under `/api/v1` with OpenAPI/Swagger.
- `packages/config` & `packages/contracts`: Shared TypeScript/ESLint configuration and shared API contract/error types where genuinely consumed by both apps.

## Consequences

- Business logic, money calculations, and authorization never run solely in React components.
- The future Android client consumes the exact same `/api/v1` REST API.
- Revisit only if team structure or platform constraints materially change.
