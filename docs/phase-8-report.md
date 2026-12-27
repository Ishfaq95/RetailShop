# Phase 8 — Customers, receivables, wallet, and advances

## What I accomplished

- Added business-specific customer profiles, with optional link to a global login
- Added an append-only receivable ledger and a separate append-only wallet ledger
- Added opening receivable, charges, payments, and reasoned receivable adjustments
- Added wallet top-up, spend, and reasoned wallet adjustments
- Kept wallet and unpaid credit as two balances. The API never returns a net customer balance
- Added customer authorization, tenant isolation, Swagger docs, and automated tests

## Implementation details

- One person can be a customer of more than one business. Each business has its own profile, receivable, and wallet
- Linking `userId` requires that login to exist, and the same user cannot be linked twice in one business
- Phone and email are unique per business when provided
- Wallet starts at zero. Advances come through top-up
- Opening receivable posts to the receivable ledger only
- A receivable payment reduces only the amount owed. It does not change the wallet
- A wallet top-up or spend changes only the wallet. It does not change the receivable
- Receivable cannot go below zero. Overpayment is rejected
- Wallet spend cannot exceed the available wallet
- Inactive customers cannot receive new ledger posts
- Idempotency keys replay the same charge, payment, top-up, or spend when the customer and amount match
- Wallet payment against a POS sale, mixed payments, and refund-to-wallet wait for later phases
- Accounting journals remain Phase 14
- Cashier can list customers, record a receivable payment, and spend wallet funds. Cashier cannot create customers or top up a wallet. Cashier also has no `wallet.read`, so the wallet ledger endpoint stays owner/manager
- Accountant default role still has no `customers.read`. That bundle was not expanded in this phase

## Database/API changes

Collections:

- `customerprofiles`
- `customerledgers`
- `walletledgers`

Endpoints:

- `GET/POST /api/v1/customers`
- `GET/PATCH /api/v1/customers/:id`
- `GET /api/v1/customers/:id/statement`
- `GET /api/v1/customers/:id/wallet`
- `POST /api/v1/customers/:id/charges`
- `POST /api/v1/customers/:id/payments`
- `POST /api/v1/customers/:id/adjustments`
- `POST /api/v1/wallets/topups`
- `POST /api/v1/wallets/adjustments`
- `POST /api/v1/wallets/spends`

## Testing performed

- `npm run typecheck` passed
- `npm test` — 25 tests passed
- Live smoke test: opening receivable `5000` and wallet `0`, top-up left receivable unchanged, payment reduced only receivable, spend reduced only wallet, overspend and overpay returned HTTP 409, and the two statements stayed separate

## Delivered

- Customer, receivable, and wallet APIs
- Manual checks in [docs/manual-testing.md](manual-testing.md)

## Remaining / known issues

- No website or mobile customer screens yet
- POS credit sales and wallet payment against a sale are Phase 9
- Online orders and customer self-service are later phases
- Refund to wallet is later
- Double-entry journals for wallet liability and receivables are Phase 14
- Customer order and sales history will appear after POS and orders exist

## Next recommended phase

Phase 9 — POS sales, receipts, mixed payments, credit sales, returns, and cancellation.
