# Phase 7 — Suppliers, purchases, partial receiving, and supplier ledger

## What I accomplished

- Added supplier profiles, opening balances, and an append-only supplier ledger
- Added purchase orders and direct purchases with server-computed discounts, tax, and totals
- Added partial and full goods receipts
- Added supplier payments and supplier returns
- Added purchase invoice attachments on local disk
- Added purchasing authorization, tenant isolation, Swagger docs, and automated tests

## Implementation details

- Creating a purchase order does not change stock or the supplier balance
- Stock and the supplier payable increase only for received quantities
- A direct purchase uses `receiveNow` and receives every line in the same transaction
- Purchase quantity can use a purchase unit when a conversion to the base unit exists
- Line totals are computed on the server. Discount cannot exceed the line amount. Tax uses basis points
- Inventory cost on receipt is the received line value, including tax and after discount, converted to a per-base-unit cost
- Partial receipt values are allocated proportionally. The final receipt takes the remaining line value
- Supplier payment reduces the payable and does not change stock
- A payment cannot exceed the supplier balance, or the unpaid received amount when a purchase is named
- Supplier return reduces stock at the current average cost and reduces the payable by the same amount
- Accounting journals are still Phase 14
- Cashier has no purchasing permissions. Inventory staff can read purchases and receive goods, but cannot pay suppliers

## Database/API changes

Collections:

- `suppliers`
- `supplierledgers`
- `purchaseorders`
- `goodsreceipts`
- `purchasepayments`
- `supplierreturns`

Endpoints:

- `GET/POST /api/v1/suppliers`
- `GET/PATCH /api/v1/suppliers/:id`
- `GET /api/v1/suppliers/:id/statement`
- `POST /api/v1/suppliers/:id/adjustments`
- `GET/POST /api/v1/purchases`
- `GET /api/v1/purchases/:id`
- `POST /api/v1/purchases/:id/cancel`
- `POST /api/v1/purchases/:id/receipts`
- `GET/POST /api/v1/purchases/:id/attachments`
- `GET /api/v1/purchases/:id/attachments/:fileId`
- `POST /api/v1/supplier-payments`
- `POST /api/v1/supplier-returns`

## Testing performed

- `npm run typecheck` passed
- `npm test` — 22 tests passed
- Live smoke test: purchase order left stock unchanged, partial receipt increased stock by 4, final receipt completed the order, and payment reduced the supplier balance

## Delivered

- Supplier, purchasing, receipt, payment, return, and statement APIs
- Manual checks in [docs/manual-testing.md](manual-testing.md)

## Remaining / known issues

- No website or mobile purchasing screens yet
- Customer wallets and receivables are Phase 8
- POS and online orders are later phases
- Double-entry journals for purchases are Phase 14
- Tax on a purchase is a configurable rate only. Legal invoice format is not claimed

## Next recommended phase

Phase 8 — customers, receivables, wallet, and advances.
