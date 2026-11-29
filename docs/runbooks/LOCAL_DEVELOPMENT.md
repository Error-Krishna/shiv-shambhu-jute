# Local Development Runbook

## Prerequisites

- Node.js >= 22 (tested on Node v24)
- `pnpm` >= 9
- Docker Desktop (for local PostgreSQL)

## Setup

1. Copy `.env.example` to `.env` (and `apps/api/.env` / `apps/web/.env.local` if running apps individually, or load root `.env`).
2. Start PostgreSQL:
   ```bash
   docker compose -f docker/docker-compose.yml up -d postgres
   ```
3. Install dependencies:
   ```bash
   pnpm install
   ```
4. Run Prisma migrations:
   ```bash
   pnpm --filter @jute/api prisma:migrate:dev
   ```
5. Provision initial owner account (no default password is ever seeded):
   ```bash
   pnpm --filter @jute/api owner:provision --email owner@example.com --name "Business Owner"
   ```
   _(The script securely prompts for the password or reads `PROVISION_OWNER_PASSWORD` without storing defaults.)_
6. Start API and Web in development mode:
   ```bash
   pnpm dev
   ```
   - Web UI: `http://localhost:3000`
   - API Base: `http://localhost:4000/api/v1`
   - OpenAPI Docs (dev): `http://localhost:4000/api/v1/docs`
   - Health Live: `http://localhost:4000/api/v1/health/live`
   - Health Ready: `http://localhost:4000/api/v1/health/ready`
