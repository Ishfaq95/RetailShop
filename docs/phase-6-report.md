# Phase 6 — Inventory ledger, balances, adjustments, counts, and reservations

## What I accomplished

- Added branch stock balances for on-hand, reserved, and available quantity
- Added an append-only stock movement ledger
- Added opening stock, adjustments, damage, and loss
- Added stock counts that post variance movements instead of overwriting balances
- Added branch transfers that write transfer-out and transfer-in in one transaction
- Added atomic reservations, release, consume, and expiry
- Added public catalogue stock according to the shop visibility setting
- Added inventory authorization, tenant isolation, Swagger docs, and automated tests

## Implementation details

- Available stock is on-hand minus reserved
- Negative on-hand, reserved, or available stock is rejected
- Quantities are stored as decimal strings and calculated with scaled integer math
- Cost uses moving weighted average with half-up rounding
- A reservation hold increases reserved quantity and does not change on-hand
- Release or expiry restores available stock exactly once
- Consume deducts on-hand and reserved together
- Pending holds expire after the business reservation window, default 30 minutes
- A background worker expires due reservations every minute
- Orders are still Phase 11, so staff reservation APIs exist now to test the engine
- Purchase receipts remain Phase 7. `purchase_receipt` is reserved in the movement list only
- Transfers complete immediately. In-transit multi-step transfer workflow is not built
- Counts cannot post a counted quantity below reserved stock
- Cashier has no inventory permissions

## Database/API changes

Collections:

- `stockbalances`
- `stockmovements`
- `stockreservations`
- `stockcounts`
- `stocktransfers`

Endpoints:

- `GET /api/v1/inventory/balances`
- `GET /api/v1/inventory/movements`
- `POST /api/v1/inventory/adjustments`
- `POST /api/v1/inventory/counts`
- `POST /api/v1/inventory/transfers`
- `GET /api/v1/inventory/reservations`
- `POST /api/v1/inventory/reservations`
- `POST /api/v1/inventory/reservations/expire`
- `POST /api/v1/inventory/reservations/:id/release`
- `POST /api/v1/inventory/reservations/:id/consume`

Public catalogue `GET /api/v1/public/shops/:slug/products` now includes variant stock.

## Testing performed

- `npm run typecheck` passed
- `npm test` — 18 tests passed
- Live smoke test: opening stock, damage, reservation hold/release, branch transfer, and public stock visibility

## Delivered

- Inventory ledger, balances, adjustments, counts, transfers, and reservations
- Manual checks in [docs/manual-testing.md](manual-testing.md)

## Remaining / known issues

- No website or mobile inventory screens yet
- Purchasing and goods receipt are Phase 7
- Customer orders that create reservations automatically are Phase 11
- POS fulfilment is Phase 9
- Accounting journals for stock value are Phase 14
- In-transit transfer workflow is not built

## Next recommended phase

Phase 7 — suppliers, purchases, partial receiving, and supplier ledger.
