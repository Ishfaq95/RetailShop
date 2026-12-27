# Deployment runbook

This runbook describes how to build and start the API and website. It does not choose a hosting provider, domain, or TLS certificate vendor. No production host has been selected.

Docker is not installed on the current Windows development machine, so these images have not been built here. Treat the Docker files as the deployment shape to run on a machine that has Docker.

## What gets deployed

| Piece | Role |
|---|---|
| API process | Express API, Socket.IO, reservation expiry, and outbox publish |
| Website | Static Vite build served by nginx |
| MongoDB replica set | Source of truth; transactions require a replica set |
| Upload volume | Local disk behind `STORAGE_DIR` until an object-storage provider is approved |

The API process currently runs the expiry and outbox loops. Do not start a second API copy against the same database unless you have confirmed overlapping workers are acceptable. A separate worker process is not split out yet.

Live payment, push, email, SMS, and object-storage providers are still unselected. Do not add provider keys until those choices are approved.

## Required secrets

Copy `deploy/compose.env.example` to `deploy/compose.env` and replace every placeholder with a long random value.

Production start refuses:

- `JWT_ACCESS_SECRET` still set to `replace-with-a-long-random-access-secret`
- missing `PAYMENT_WEBHOOK_SECRET`
- `PAYMENT_WEBHOOK_SECRET` still set to `replace-with-a-long-sandbox-webhook-secret`

Never commit `deploy/compose.env` or `apps/backend/.env`.

## HTTPS

Deployed environments must use HTTPS. The compose file serves HTTP on ports 4000 and 8080 for a local production-like stack. Put TLS on the reverse proxy or load balancer in front of that stack. Do not invent a production URL in this repository.

Set:

- `CORS_ORIGIN` to the real website origin
- `TRUST_PROXY=true` when nginx or another proxy sets `X-Forwarded-*`
- mobile `API_BASE_URL` to the real HTTPS API origin before a store build

## Build and start with Docker

On a machine with Docker:

```bash
copy deploy\compose.env.example deploy\compose.env
```

Edit the secrets, then:

```bash
docker compose --env-file deploy/compose.env up --build
```

Expected local ports:

- Website: `http://localhost:8080`
- API: `http://localhost:4000`
- Readiness: `http://localhost:4000/health/ready`

Swagger is off in production unless `SWAGGER_ENABLED=true`.

## Build without Docker

```bash
npm ci
npm run build
```

Then start the API with production environment variables:

```bash
npm run start --workspace=@retail/backend
```

Serve `apps/web/dist` as static files and proxy `/api`, `/health`, and `/socket.io` to the API. `deploy/nginx.conf` is the reference proxy config.

## Health checks

| Path | Meaning |
|---|---|
| `GET /health` and `GET /health/live` | Process is running |
| `GET /health/ready` | MongoDB answered a ping; `503` if not |
| `GET /health/metrics` | Uptime, Mongo readiness, and memory. No shop sales figures |

Point the process monitor at `/health/live` and the load balancer at `/health/ready`.

## Mobile release builds

Release Android and iOS builds must not ship `localhost` or `127.0.0.1`. Change `apps/mobile/src/config.ts` to the real HTTPS API origin after that origin exists. See [ios-release.md](ios-release.md).

## What this runbook does not do

- It does not deploy to a named cloud
- It does not claim Docker images were built on the current Windows machine
- It does not produce an IPA
- It does not select payment, push, email, SMS, or object-storage providers
