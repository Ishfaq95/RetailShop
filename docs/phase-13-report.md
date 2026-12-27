# Phase 13 — Payment abstraction, webhooks, and refunds

## What I accomplished

- Added a payments collection linked to an order or sale, customer, and business
- Recorded cash, bank, card, wallet, and other manual payments
- Supported full and partial payments against posted unpaid amounts
- Added pending confirmation for bank transfers and similar manual methods
- Stored payment references and proof attachments
- Added a provider-agnostic gateway adapter with a sandbox implementation
- Verified webhook signatures and processed duplicate events once
- Created refunds against original payments, including partial refunds
- Added Swagger docs and automated tests

## Implementation details

- Checkout stays COD or pay-at-shop. Online prepayment was not confirmed.
- A payment can be collected only after fulfilment or a credit sale has posted an unpaid amount
- Fulfilment still posts receivable. A successful payment reduces that receivable
- Wallet payments spend wallet and reduce receivable. Wallet and receivable stay separate until then
- A pending bank payment does not reduce receivable until staff confirm it
- Gateway payments stay pending until a verified webhook marks them paid or failed
- Staff cannot confirm a gateway payment from a client success claim
- Duplicate webhook event ids with the same payload are ignored
- Refunds restore receivable. A wallet refund also credits the wallet
- Cashiers can record and read payments. Cashiers cannot refund
- No live payment provider is integrated. JazzCash, Stripe, and similar gateways wait for approval
- Journals remain Phase 14

## Database/API changes

Collections:

- `payments`
- `refunds`
- `paymentWebhookEvents`
- `customerorders` now stores `paidMinor` and `refundedMinor`

Endpoints:

- `GET /api/v1/payments`
- `POST /api/v1/payments`
- `POST /api/v1/payments/intents`
- `GET /api/v1/payments/:id`
- `POST /api/v1/payments/:id/confirm`
- `POST /api/v1/payments/:id/attachments`
- `GET /api/v1/payments/:id/attachments/:fileId`
- `GET /api/v1/refunds`
- `POST /api/v1/refunds`
- `POST /api/v1/webhooks/:provider`

## Testing performed

- `npm run typecheck` passed
- `npm test` — backend 45 tests and mobile 3 tests
- Live smoke: pending bank `8000` left receivable `18000`, confirm plus sandbox webhook paid the order, duplicate webhook was ignored, refund of `8000` restored receivable `8000`, wallet stayed `0`
- Swagger Payments group is present with titles, descriptions, request examples, and Try it out

## Delivered

- Payment, webhook, and refund APIs
- Manual checks in [docs/manual-testing.md](manual-testing.md)

## Remaining / known issues

- Live gateway integration waits for a selected provider
- Journals are Phase 14
- Owner website payment screens are Phase 15
- Staff mobile payment screens are Phase 16
- Notifications are Phase 17
- Android runtime still waits for Android Studio on this machine

## Next recommended phase

Phase 14 — expenses, cash management, accounting posting, and financial reports. The posting matrix still needs approval before implementation.
