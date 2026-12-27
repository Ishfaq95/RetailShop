# Phase 11 — Order management, reservation lifecycle, and partial fulfilment

## What I accomplished

- Added the staff order queue and order detail APIs
- Added confirm, reject, status, fulfil, and cancel actions
- Stopped automatic expiry after an order is confirmed
- Posted stock, receivable, and COGS only for fulfilled quantities
- Kept remaining quantity reserved while an order stays open
- Released leftover reserved stock on reject or cancel
- Recorded status history with actor, time, and reason
- Added Swagger docs and automated tests

## Implementation details

- Pending orders still expire with their reservations
- Confirming an order turns off reservation auto-expiry
- Reject is allowed only while the order is pending
- Status can move from confirmed to processing, then to ready for pickup or out for delivery
- Fulfilment is allowed after confirm, including partial line quantities
- Partial fulfilment leaves the remainder reserved
- Completing every remaining quantity marks the order completed
- Cancel releases leftover reserved stock. If some quantity was already fulfilled, the order is marked completed after the remainder is cancelled
- COD and pay-at-shop fulfilment increases customer receivable for the fulfilled amount. Wallet is unchanged
- Payment collection remains Phase 13
- Accounting journals remain Phase 14
- Delivery assignment remains Phase 12
- Cashier default role cannot manage orders. Owner and Manager can
- A staff member cannot read another business’s order

## Database/API changes

Collections:

- `orderfulfilments`
- `customerorders` now stores posted amounts, cancelled quantities, and status history

Endpoints:

- `GET /api/v1/orders`
- `GET /api/v1/orders/:id`
- `POST /api/v1/orders/:id/confirm`
- `POST /api/v1/orders/:id/reject`
- `POST /api/v1/orders/:id/status`
- `POST /api/v1/orders/:id/fulfil`
- `POST /api/v1/orders/:id/cancel`

## Testing performed

- `npm run typecheck` passed
- `npm test` — backend 35 tests and mobile 3 tests
- Live smoke: confirm then partial fulfil of `ORD-000001`, posted `18000`, on-hand `2`, reserved `1`, receivable `18000`

## Delivered

- Staff order management APIs
- Manual checks in [docs/manual-testing.md](manual-testing.md)

## Remaining / known issues

- Pickup and delivery assignment are Phase 12
- Order payment recording and refunds are Phase 13
- Journals are Phase 14
- Owner website order screens are Phase 15
- Staff mobile order screens are Phase 16
- Notifications are Phase 17

## Next recommended phase

Phase 12 — pickup and delivery operations.
