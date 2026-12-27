# Operations runbook

Use this after the API is running. Local development still uses `npm run mongo:local` and `npm run dev:backend`.

## Process layout

One API process serves HTTP, Socket.IO, reservation expiry every 60 seconds, and outbox publish every 2 seconds. Structured logs go to stdout through pino. Secrets in request bodies and authorization headers are redacted.

On `SIGTERM` or `SIGINT` the process stops the timers, closes Socket.IO, stops accepting HTTP, and disconnects MongoDB. If that takes more than 10 seconds, the process exits with code 1.

## Monitoring

Check these without authentication:

- `GET /health/live` — process up
- `GET /health/ready` — MongoDB ping
- `GET /health/metrics` — uptime, `mongoReady`, `rssBytes`, `heapUsedBytes`

If the API is on the public internet, restrict `/health/metrics` at the reverse proxy. The payload has no shop totals, but it is still operator data.

Watch logs for:

- `Reservation expiry failed`
- `Outbox publish failed`
- `Shutting down`
- `Forced shutdown after timeout`

A ready check that stays `503` means the API cannot serve shop traffic even if `/health/live` is `200`.

## Logs and request ids

Every API response includes `meta.requestId` or `error.requestId`. Ask the reporter for that id, then search the API logs.

`LOG_LEVEL` defaults to `info`. Use `debug` only while investigating.

## Backups

Local and first-host backups use the Node scripts because `mongodump` may be absent:

```bash
npm run backup
```

Restore into a check database first. See [backup-restore.md](backup-restore.md).

Still not configured:

- Encrypted off-site copies
- A retention period
- Point-in-time recovery
- Managed Atlas backup

Keep the upload volume with the database backup. Product images and proofs live in `STORAGE_DIR`.

## Rate limits and abuse

Defaults:

- Auth: 20 attempts per 15 minutes
- Public catalogue: 120 requests per minute
- Payment webhooks: 60 requests per minute

A `429` during testing often means the same IP already used the auth limit. Wait for the window or restart the API process in local development.

## Swagger

Development and test expose `/api/docs`. Production hides Swagger unless `SWAGGER_ENABLED=true`. Do not leave Swagger open on a public production host.

## Incident checks

1. `GET /health/live` and `GET /health/ready`
2. Confirm MongoDB is a replica set and the API can ping it
3. Confirm disk space for `STORAGE_DIR` and MongoDB data
4. Confirm the website origin is in `CORS_ORIGIN`
5. Confirm mobile release builds point at the HTTPS API, not localhost
6. If sockets fail, confirm the proxy upgrades `/socket.io`

## What operators must not do

- Do not edit posted ledger rows; use reversal flows
- Do not restore over a live database without a fresh backup and a planned outage
- Do not put JWT, webhook, or future provider secrets in the website or mobile app
- Do not claim tax or invoice legal compliance from this software alone
