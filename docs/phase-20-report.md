# Phase 20 — Production deployment, monitoring, CI/CD, operational runbooks, and release readiness

## What I accomplished

- Hardened production start so placeholder JWT and webhook secrets are refused
- Added live, ready, and metrics health checks, trust-proxy support, and Swagger gating
- Added graceful shutdown for the API process
- Added Dockerfiles, compose, nginx, GitHub Actions, and a local `npm run ci` command
- Wrote deploy, operations, iOS export, and release-readiness runbooks

## Implementation details

Production `NODE_ENV` now requires a real `JWT_ACCESS_SECRET` and `PAYMENT_WEBHOOK_SECRET`. `TRUST_PROXY` can be enabled behind nginx. Swagger stays on in development and test, and stays off in production unless `SWAGGER_ENABLED=true`.

`GET /health/ready` now pings MongoDB. `GET /health/live` reports process liveness. `GET /health/metrics` reports uptime, Mongo readiness, and memory. The API stops timers, Socket.IO, HTTP, and MongoDB on `SIGTERM` or `SIGINT`.

The backend production build excludes test files. Docker and compose files describe a replica-set MongoDB, API, and nginx website. This Windows machine does not have Docker, so those images were not built here.

No hosting provider, production URL, payment provider, push provider, email provider, SMS provider, or object-storage provider was selected. No IPA was exported.

## Database/API changes

- No new collections
- New health paths: `GET /health/live`, `GET /health/metrics`
- `GET /health/ready` returns `503` when MongoDB ping fails
- Production can hide `/api/docs` and `/api/docs.json`

## Testing performed

- `npm run typecheck` passed for shared, backend, mobile, and website
- Backend tests: 67 passed, including production secret guards and Swagger gating
- Mobile tests: 6 passed
- Website unit tests: 2 passed
- `npm run build` produced shared, backend, and website production output
- Local API: `/health/live` returned `ok`, `/health/ready` returned `ready`, `/health/metrics` returned `mongoReady: true`
- Swagger listed the health endpoints and Try it out on `/health/metrics` returned 200
- Docker was not available, so compose images were not built
- iOS archive and IPA export still need a Mac

## Delivered

- Production config guards, monitoring endpoints, CI files, Docker/nginx artifacts, and operational runbooks

## Remaining / known issues

- No production host, domain, or TLS certificates are chosen
- Docker images were not built on this machine
- The API process still runs reservation expiry and outbox publish; a separate worker is not split out
- Uploads still use local disk
- Encrypted off-site backups and a retention policy are not configured
- Live FCM/APNs, email, SMS, and payment gateway stay pending until providers are approved
- Mobile release builds still point at development localhost URLs until a real HTTPS API origin exists
- iOS runtime and IPA export still need a Mac
- Local tax and invoice review is still required before any legal compliance claim

## Next recommended phase

Phase 21 — SaaS subscription billing after the business model and provider are approved. Do not start it until this phase is accepted.
