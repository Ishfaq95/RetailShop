# Phase 12 — Pickup and delivery operations

## What I accomplished

- Added pickup and delivery jobs for confirmed orders
- Added staff assignment and manual courier assignment
- Required assignment before a delivery order can go out
- Completed pickup and delivery handover, including partial quantities
- Recorded proof notes and proof images
- Handled failed delivery and return-to-shop
- Added configurable delivery fees
- Added Swagger docs and automated tests

## Implementation details

- Confirming an order creates one pickup or delivery job
- Pickup jobs do not need assignment
- Delivery jobs can be assigned to shop staff or a manual courier
- A delivery order cannot move to out for delivery until it is assigned
- Completing a job fulfils remaining or selected quantities
- Partial handover leaves the remainder reserved
- The delivery fee posts to receivable on the first fulfilment
- Pickup fee is always zero
- Failed delivery keeps unfulfilled reserved stock reserved
- Return-to-shop is allowed after a failed delivery
- If nothing was fulfilled, return-to-shop puts the order back to processing
- Already fulfilled quantities are not reversed here
- Delivery staff see only jobs assigned to them
- Cashiers cannot list delivery jobs
- No third-party delivery provider is integrated

## Database/API changes

Collections:

- `deliveries`
- `customerorders` now stores delivery fee, contact name, and contact phone
- Business settings now include pickup/delivery flags and fee rules

Endpoints:

- `GET /api/v1/deliveries`
- `POST /api/v1/deliveries`
- `GET /api/v1/deliveries/:id`
- `POST /api/v1/deliveries/:id/assign`
- `POST /api/v1/deliveries/:id/complete`
- `POST /api/v1/deliveries/:id/fail`
- `POST /api/v1/deliveries/:id/return`
- `POST /api/v1/deliveries/:id/proof`
- `GET /api/v1/deliveries/:id/proof/:fileId`

## Testing performed

- `npm run typecheck` passed
- `npm test` — backend 39 tests and mobile 3 tests
- Live smoke: delivery order total `23000` with fee `5000`, assigned, dispatched, completed, receivable `23000`, on-hand `1`, reserved `0`

## Delivered

- Pickup and delivery APIs
- Manual checks in [docs/manual-testing.md](manual-testing.md)

## Remaining / known issues

- Order payment recording and refunds are Phase 13
- Journals are Phase 14
- Owner website delivery screens are Phase 15
- Staff mobile delivery screens are Phase 16
- Notifications are Phase 17
- Android runtime still waits for Android Studio on this machine

## Next recommended phase

Phase 13 — payment abstraction, webhooks, and refunds.
