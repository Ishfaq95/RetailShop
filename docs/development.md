# Local development

## Prerequisites

- Node.js 20 or 22 LTS recommended. Node 24 currently works for the backend.
- npm
- A MongoDB replica set

This Windows machine does not have a system MongoDB service. Use the project helper, which starts a local replica set with the MongoDB binary cached by `mongodb-memory-server`:

```bash
npm install
npm run mongo:local
```

Keep that process running. It stores data in `data/mongo` and listens on `127.0.0.1:27017` as replica set `rs0`.

If a system MongoDB replica set is installed later, point `MONGO_URI` at that deployment instead.

## Backend

```bash
copy .env.example apps/backend/.env
```

Replace `JWT_ACCESS_SECRET` with a long random value. Optional `PAYMENT_WEBHOOK_SECRET` signs sandbox payment webhooks. Then:

```bash
npm run build --workspace=@retail/shared
npm run dev:backend
```

Useful URLs:

- Health: `http://localhost:4000/health` and `http://localhost:4000/health/live`
- Readiness: `http://localhost:4000/health/ready`
- Metrics: `http://localhost:4000/health/metrics`
- OpenAPI UI: `http://localhost:4000/api/docs`

In Swagger, register or login, copy `accessToken`, click **Authorize**, then try the other endpoints.
- Auth API: `http://localhost:4000/api/v1/auth`

Product images are stored under `STORAGE_DIR` (default `uploads`) and served through authorized API routes.

## Tests

```bash
npm test
npm run test:e2e
```

`npm test` runs backend, mobile, and website unit tests. `npm run test:e2e` runs the Playwright website flow and needs the API and website running.

Backup, restore, and a local load check:

```bash
npm run backup
npm run load:check
```

See [backup-restore.md](backup-restore.md). After automated tests, follow [manual-testing.md](manual-testing.md).

Tests start an in-memory MongoDB replica set. They do not require the local helper to be running.

## Password reset in development

`POST /api/v1/auth/password/forgot` creates a 6-digit OTP and emails it through Gmail. Set `GMAIL_USER` and `GMAIL_APP_PASSWORD` in `apps/backend/.env`. The OTP is never shown on the website or returned by the API. Complete the reset with `POST /api/v1/auth/password/reset` using email, OTP, and the new password.

## Owner website

```bash
npm run dev:web
```

Open `http://localhost:5173`. Vite proxies `/api`, `/health`, and `/socket.io` to the backend on port 4000.

## Customer website

```bash
npm run dev:customer-web
```

Open `http://localhost:5174`. Vite proxies `/api`, `/health`, `/pay`, and `/socket.io` to the backend on port 4000. The first screen is the shop list. Choose a shop to open its tabs.

## Customer mobile app

The React Native app lives in `apps/mobile`. It targets Android and iOS.

```bash
npm start --workspace=@retail/mobile
```

For USB debugging on Android, keep `apps/mobile/src/config.ts` at `http://127.0.0.1:4000` and run `adb reverse tcp:4000 tcp:4000` and `adb reverse tcp:8081 tcp:8081`. After adding React Navigation, rebuild the Android app. A physical iPhone cannot reach this PC through `localhost`. A Mac must run `pod install` after those native libraries are added.

Android runtime needs JDK 17 and the Android SDK. On this Windows machine:

- `JAVA_HOME` is `C:\Program Files\Microsoft\jdk-17.0.21.103-hotspot`
- `ANDROID_HOME` is `E:\Android\Sdk`
- The debug AVD is `RetailShop_API37`
- Keep `GRADLE_USER_HOME` on a short path such as `E:\g` so native Windows builds do not hit the 260-character path limit
- The Android app uses CMake 3.31.6 so Ninja can compile gesture-handler native objects on Windows
- The emulator needs Windows Hypervisor Platform. After that Windows feature is enabled, reboot before starting the AVD

```bash
npm start --workspace=@retail/mobile
npm run android --workspace=@retail/mobile
```

iOS runtime needs a Mac:

```bash
cd apps/mobile/ios
pod install
```

See [architecture/ios-handoff.md](architecture/ios-handoff.md) and [../apps/mobile/README.md](../apps/mobile/README.md).

## Production-like checks

```bash
npm run ci
```

Docker is not installed on this Windows machine. Deployment files and runbooks are in [deploy.md](deploy.md), [operations.md](operations.md), and [release-readiness.md](release-readiness.md).
