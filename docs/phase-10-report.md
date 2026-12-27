# Phase 10 — Customer mobile catalogue, cart, and checkout

## What I accomplished

- Added customer cart, checkout, order history, tracking, and shop-account APIs
- Submitted pending COD and pay-at-shop orders with stock reservation in one transaction
- Scaffolded one React Native CLI app with Android and iOS projects
- Built customer screens that call the real APIs: auth, shop open, catalogue, cart, checkout, confirmation, tracking, and account
- Added shop QR scanning, slug entry, and `retailshop://shop/<slug>` deep links
- Documented every Phase 10 API in Swagger

## Implementation details

- A customer cart belongs to one user and one business. Carts never mix shops
- Checkout prices lines on the server. Client totals are rejected
- COD and pay-at-shop stay unpaid and use the shop reservation window
- Insufficient stock creates neither an order nor a reservation
- Submitting an order reserves tracked stock and does not reduce on-hand quantity
- A customer can list and track only their own orders
- The linked customer profile is created on first cart, order, or account access
- Wallet and receivable stay separate on the shop account screen
- Delivery requires an address. Delivery fee is `0` because no fee rule was approved
- Wallet checkout, gateway payment, and staff confirm/fulfil remain later phases
- Staff mobile screens remain Phase 16
- Push libraries remain Phase 17
- Display name is Retail Shop. Bundle / application id is `com.retailshop.management`
- Hermes and the React Native 0.89 new architecture default are enabled
- iOS uses CocoaPods. The project was generated with `--skip-spm`
- Camera, local-network usage strings, and the `retailshop` URL scheme are in the native projects

## Database/API changes

Collections:

- `carts`
- `customerorders`

Endpoints:

- `GET /api/v1/public/shops/:slug` now also returns `id`, `branches`, and `taxRateBps`
- `GET /api/v1/public/shops/:slug/categories`
- `GET /api/v1/customer/carts/:businessId`
- `PUT /api/v1/customer/carts/:businessId`
- `POST /api/v1/customer/orders`
- `GET /api/v1/customer/orders`
- `GET /api/v1/customer/orders/:id`
- `GET /api/v1/customer/businesses/:businessId/account`

## Testing performed

- `npm run typecheck` passed
- `npm test` — backend 32 tests and mobile 3 tests
- Live smoke: public shop, cart, `ORD-000001` total `18000`, reserved stock, account balances `0` / `0`, second customer `409` when stock was gone
- Swagger lists the Phase 10 customer and public catalogue paths with titles and descriptions

## Delivered

- Customer cart and order APIs
- Android and iOS customer app source in `apps/mobile`
- Manual checks in [docs/manual-testing.md](manual-testing.md)

## Remaining / known issues

- This Windows machine has no JDK or Android SDK, so the Android app was not installed or launched here
- iOS cannot be compiled, `pod install` cannot run, and an IPA cannot be produced on Windows
- After the first Mac `pod install`, commit `ios/Podfile.lock`
- A physical phone must use the development PC LAN IP in `apps/mobile/src/config.ts`
- Staff order queue, confirm, reject, and fulfil are Phase 11
- Pickup and delivery operations are Phase 12
- Wallet checkout and gateway payments are later phases
- Website remains Phase 15

## Next recommended phase

Phase 11 — staff order queue, confirm or reject, reservation lifecycle, and fulfilment.
