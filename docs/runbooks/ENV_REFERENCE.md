# Environment Variable Reference

> **Security Rule:** Never commit `.env` files or real secrets. Only `.env.example` with safe placeholders belongs in source control.

## API (`apps/api`)

| Variable                | Required | Example / Default                                                       | Description                                                                   |
| :---------------------- | :------- | :---------------------------------------------------------------------- | :---------------------------------------------------------------------------- |
| `NODE_ENV`              | Yes      | `development`                                                           | `development` \| `test` \| `staging` \| `production`                          |
| `API_PORT`              | No       | `4000`                                                                  | HTTP port for NestJS API                                                      |
| `DATABASE_URL`          | Yes      | `postgresql://jute:jute_dev_only@localhost:5432/jute_dev?schema=public` | Primary PostgreSQL connection string                                          |
| `SESSION_SECRET`        | Yes      | _(min 32 random chars)_                                                 | Secret used for signing/HMAC protection                                       |
| `SESSION_COOKIE_NAME`   | No       | `jute_session`                                                          | Name of HttpOnly session cookie                                               |
| `SESSION_TTL_HOURS`     | No       | `12`                                                                    | Session expiration duration in hours                                          |
| `CORS_ORIGINS`          | Yes      | `http://localhost:3000`                                                 | Comma-separated strict origin allowlist                                       |
| `OWNER_BOOTSTRAP_TOKEN` | No       | _(min 32 random chars when enabled)_                                    | Optional one-time token enabling `/api/v1/auth/bootstrap` when 0 owners exist |
| `SWAGGER_ENABLED`       | No       | `true` (dev) / `false` (prod)                                           | Enables OpenAPI UI at `/api/v1/docs`                                          |
| `LOG_LEVEL`             | No       | `info`                                                                  | Pino log level (`debug`, `info`, `warn`, `error`)                             |
| `TRUST_PROXY`           | No       | `false`                                                                 | Set `true` behind managed cloud reverse proxy                                 |

## Web (`apps/web`)

| Variable                   | Required | Example / Default              | Description                  |
| :------------------------- | :------- | :----------------------------- | :--------------------------- |
| `NEXT_PUBLIC_API_BASE_URL` | Yes      | `http://localhost:4000/api/v1` | Base URL for NestJS REST API |
