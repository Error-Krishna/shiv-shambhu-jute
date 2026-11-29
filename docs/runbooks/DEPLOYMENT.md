# Production Deployment Runbook

- **Last Updated:** 2026-11-29
- **Architecture:** Modular Monolith (`apps/api` NestJS + `apps/web` Next.js + PostgreSQL 16 + private disk volume)

## 1. Prerequisites & Environment Variables

Ensure production `.env` secrets are injected securely (never committed to Git):

- `NODE_ENV=production`
- `API_PORT=4000`
- `DATABASE_URL=postgresql://<user>:<strong-password>@<pg-host>:5432/<db>?sslmode=require`
- `SESSION_SECRET` (minimum 32 high-entropy random characters)
- `CORS_ORIGINS=https://app.<your-domain>` (exact HTTPS origin, never `*`)
- `TRUST_PROXY=true` (when behind Nginx / Caddy / Load Balancer so `req.ip` and secure cookies work accurately)
- `SWAGGER_ENABLED=false` (disable public API docs in production)
- `OWNER_BOOTSTRAP_TOKEN` (leave **unset** in production after provisioning the owner via CLI!)
- `PRIVATE_STORAGE_DIR=/var/lib/jute/private-storage` (persistent encrypted volume outside web root)
- `NEXT_PUBLIC_API_BASE_URL=https://app.<your-domain>/api/v1` (or `https://api.<your-domain>/api/v1` built into `apps/web`)

## 2. Database Migration & Initial Owner Provisioning

```bash
pnpm --filter @jute/api prisma:migrate:deploy
pnpm --filter @jute/api owner:provision --email <owner-email> --name "<owner-name>"
```

## 3. Reverse Proxy & Security Checklist

1. Terminate TLS (HTTPS) via Nginx / Caddy / managed ingress with HSTS enabled.
2. Route `/api/v1/*` -> `127.0.0.1:4000` and `/*` -> `127.0.0.1:3000`.
3. Never expose PostgreSQL port `5432` publicly; restrict to VPC / localhost.
4. Set max body upload size on Nginx >= `6m` so `<= 5 MB` receipt/statement uploads succeed cleanly.
5. Schedule nightly encrypted `pg_dump -Fc` + `PRIVATE_STORAGE_DIR` tarball backups to off-box object storage.
6. Monitor `GET /api/v1/health/live` (liveness) and `GET /api/v1/health/ready` (DB connectivity).

## 4. Pending Client Confirmations Before Production Go-Live

1. Client accountant sign-off on `BusinessSettings` (GSTIN, state, legal name, invoice terms) and all `TaxRate` entries (`gstConfigApproved=true`, `isApprovedByAccountant=true`).
2. Hosting region, domain name, and RPO/RTO backup retention policy.
3. Live RBI Account Aggregator FIP/TSP credentials (`AA_LIVE_CLIENT_ID`, `AA_LIVE_API_BASE_URL`) if upgrading from CSV/XLSX import + AA Sandbox to live feeds.
