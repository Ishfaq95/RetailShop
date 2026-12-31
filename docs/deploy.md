# Deployment runbook

This runbook describes how to build and start the API and website. The hosted setup is described in [Netlify and MongoDB Atlas](#netlify-and-mongodb-atlas). The sections before it cover the self-hosted Docker and Node options.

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

## Netlify and MongoDB Atlas

| Environment | Git branch | Swagger |
|---|---|---|
| Dev | `dev` | On at `/api/docs` |
| Production | `main` | Off |

Each environment is its own Netlify project with its own Atlas cluster and secrets. Customers use `/` and staff use `/admin`.

`npm run build:netlify` builds both websites into `dist/netlify`. `netlify/functions/api.mjs` runs the Express app for `/api/*`, `/health`, `/health/*`, and `/pay/*`. Compared with the self-hosted server:

- Uploads are stored in the Netlify Blobs store named `uploads`.
- Notifications are published after each write request.
- Expired reservations and orders are cleared at most once a minute during traffic, and every 10 minutes by `netlify/functions/maintenance.mjs`.
- Websites refresh order, delivery, dashboard, and notification data every 60 seconds instead of using Socket.IO.
- Login attempt limits are stored in the `ratelimits` collection.

### Environment variables

Set these in each Netlify project. Do not put them in `netlify.toml`.

| Name | Value |
|---|---|
| `MONGO_URI` | Atlas connection string including the database name, for example `...mongodb.net/retail_shop?retryWrites=true&w=majority` |
| `JWT_ACCESS_SECRET` | Random value of at least 32 characters |
| `PAYMENT_WEBHOOK_SECRET` | Random value of at least 16 characters |
| `SWAGGER_ENABLED` | `true` on dev only |
| `GMAIL_USER` | Gmail address that sends password-reset OTP |
| `GMAIL_APP_PASSWORD` | Gmail App Password, not the normal Gmail password |

The functions always run in production mode. `CORS_ORIGIN` and `PUBLIC_API_ORIGIN` default to the project's main URL, so set them only to override that.

### Release a change

1. Commit and push to `dev`. Netlify deploys it to the dev project.
2. Check the dev project, including `/health/ready`.
3. Merge `dev` into `main` and push. Netlify deploys it to production.

To roll back, open an earlier deploy in Netlify and publish it. Each published deploy uses 15 credits on credit-based plans.

### Rotate secrets

Replace `JWT_ACCESS_SECRET` or `PAYMENT_WEBHOOK_SECRET` in the Netlify project and redeploy. Replacing `JWT_ACCESS_SECRET` invalidates current access tokens, and signed-in users get new ones through their refresh tokens. To rotate the database password, change it in Atlas, update `MONGO_URI`, and redeploy straight away.

### Backups

Atlas Free clusters have no free automatic backups. From PowerShell:

```powershell
$env:MONGO_URI = "<atlas connection string>"
$env:STORAGE_DIR = "no-local-uploads"
npm run backup
Remove-Item Env:MONGO_URI, Env:STORAGE_DIR
```

This copies the database to `backups/`. It does not copy uploads from Netlify Blobs. List those with `netlify blobs:list uploads` and download them with `netlify blobs:get`.

### Test locally

```powershell
npm run build:netlify
$env:MONGO_URI = "mongodb://127.0.0.1:27017/retail_shop_netlify?replicaSet=rs0"
$env:JWT_ACCESS_SECRET = "<local random value>"
$env:PAYMENT_WEBHOOK_SECRET = "<local random value>"
$root = (Get-Location).Path
Push-Location ..
npx netlify-cli dev --offline --cwd $root --dir "$root\dist\netlify"
```

Starting from the parent folder skips the Netlify CLI prompt that asks which workspace to use.

## Mobile release builds

Release Android and iOS builds must not ship `localhost` or `127.0.0.1`. Change `apps/mobile/src/config.ts` to the real HTTPS API origin after that origin exists. See [ios-release.md](ios-release.md).

## What this runbook does not do

- It does not claim Docker images were built on the current Windows machine
- It does not produce an IPA
- It does not select payment, push, email, or SMS providers
