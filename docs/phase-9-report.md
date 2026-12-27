# Phase 9 — POS sales, receipts, mixed payments, credit, returns, and cancellation

## What I accomplished

- Added immediate POS sales with server-side pricing
- Added mixed payments, including cash, bank, card, wallet, and other
- Added unpaid and partially paid credit sales when a customer is named
- Added receipt numbers and receipt data for reprint
- Added sales returns with restock or damage disposition
- Added cancellation of a completed sale that has no returns
- Added POS authorization, tenant isolation, Swagger docs, and automated tests

## Implementation details

- POS handover is immediate. Stock, COGS, wallet, and receivable post when the sale is created
- The server resolves the branch price, then the default price. Client totals are rejected
- Discount cannot exceed the line amount. Tax uses the business `taxRateBps` setting, default `0`
- Payments cannot exceed the sale total
- A walk-in sale must be fully paid. Wallet or unpaid credit requires a customer
- Wallet payment reduces only the wallet. Unpaid remainder increases only the receivable
- A later customer payment can clear that receivable through the Phase 8 payment API
- Restock returns goods at the original sale cost. Damage records the return and does not increase sellable stock
- A return first reduces this sale’s remaining credit. Any leftover amount must be covered by refunds
- Cancel restocks the sold quantities, restores wallet payments, and reverses this sale’s remaining credit
- A sale with returns cannot be cancelled
- Accounting journals remain Phase 14
- Cashier can create and read sales. Cashier cannot return or cancel. Inventory staff cannot sell
- Legal invoice format is not claimed

## Database/API changes

Collections:

- `sales`
- `salereturns`
- `counters`

Endpoints:

- `POST /api/v1/pos/sales`
- `GET /api/v1/sales`
- `GET /api/v1/sales/:id`
- `POST /api/v1/sales/:id/returns`
- `POST /api/v1/sales/:id/cancel`
- `PATCH /api/v1/businesses/current/settings` now also accepts `taxRateBps`

## Testing performed

- `npm run typecheck` passed
- `npm test` — 30 tests passed
- Live smoke test: cash sale `POS-000001` total `36000`, stock left `3`, mixed wallet/cash sale left wallet `0` and receivable `5000`

## Delivered

- POS sale, receipt, return, and cancel APIs
- Manual checks in [docs/manual-testing.md](manual-testing.md)

## Remaining / known issues

- No website or mobile POS screens yet
- Online orders and partial fulfilment are Phase 11
- Gateway payments and the payments collection are Phase 13
- Double-entry journals for sales are Phase 14
- Receipt data is JSON. Printed invoice layout waits for later UI phases

## Next recommended phase

Phase 10 — customer mobile catalogue, cart, and checkout on Android and iOS.
