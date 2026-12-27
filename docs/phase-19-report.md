# Phase 19 — End-to-end QA, security review, load/concurrency, backup/restore

## What I accomplished

- Rechecked the critical scenarios and added the missing concurrent customer last-item, expiry, suspension, failed-payment, and isolation cases
- Fixed background order expiry and scoped staff expiry to the current shop
- Added upload magic-byte checks, HS256-only access tokens, and public/webhook rate limits
- Added backup, restore, and local load-check scripts, and restored a live dump into a separate check database
- Added a Playwright website flow for sign-in, catalogue search, orders, and the skip link
- Fixed website login so a successful sign-in actually opens the shop screens

## Implementation details

The expiry worker now releases due reservations and then marks pending orders expired. Staff `POST /inventory/reservations/expire` only expires orders for the current business.

Uploads for products, payments, expenses, purchases, and delivery proof must match the declared file type. Public catalogue routes and payment webhooks now have rate limits. Access tokens are signed and verified with HS256 only.

`npm run backup` writes Extended JSON plus uploads. `npm run restore` verifies checksums and counts. `npm run load:check` measures local health and public catalogue timings. `npm run test:e2e` runs the Playwright website flow.

No new business modules, providers, or subscription billing were added.

## Database/API changes

- No new collections
- Staff expiry is tenant-scoped
- Public and webhook routes can return `429 RATE_LIMITED`
- Upload endpoints reject files whose bytes do not match the declared type

## Testing performed

- `npm run typecheck` for backend and website passed
- Backend tests: 64 passed, including 8 Phase 19 cases
- Mobile tests: 6 passed
- Website unit tests: 2 passed
- Playwright: owner sign-in, catalogue SKU search, orders screen, skip link
- Live backup restored into `retail_shop_restore_check`: 34 users and 9 customer orders matched, then the check database was dropped
- Local load check: 60 requests, 0 server errors, 0 rate-limit responses at the default concurrency
- USB phone was not required for this phase; iOS runtime still needs a Mac

## Delivered

- QA coverage for the remaining critical scenarios, security fixes, concurrency checks, backup/restore validation, and website end-to-end flow

## Remaining / known issues

- Other lists such as purchases, expenses, journals, audit, and inventory movements still use their earlier hard limits
- Live FCM/APNs, email, and SMS stay pending until providers are approved
- Production backup encryption, retention, and off-site copies are not configured
- Load numbers are local measurements, not a production capacity claim
- iOS runtime still needs a Mac
- Local tax and invoice review is still required before any legal compliance claim

## Next recommended phase

Phase 20 — production deployment, monitoring, CI/CD, operational runbooks. Do not start it until this phase is accepted.
