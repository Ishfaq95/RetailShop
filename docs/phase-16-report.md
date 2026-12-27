# Phase 16 — Owner and staff mobile workflows

## What I accomplished

- Added a staff experience in the same React Native app as the customer shop
- Chose customer or staff navigation from server memberships after login
- Let a person who is both a customer and a staff member switch experience
- Built staff screens for business switch, dashboard, order queue, stock lookup, permitted adjustments, and delivery tasks
- Hid staff actions the current permission set cannot use
- Kept every staff screen on live APIs

## Implementation details

After login the app reads `GET /api/v1/auth/me`. A user with no membership stays on the customer home. A user with a membership opens the staff workspace. The client never grants itself permissions. `GET /api/v1/access` decides which staff actions appear.

The staff dashboard reads `GET /api/v1/dashboard`. Counters are the same role-appropriate figures as the website. Unfulfilled orders are not shown as sales.

Order actions call confirm, reject, status, fulfil, and cancel. Fulfilment sends `lineId` and a quantity. The server prices and posts stock.

Stock lookup reads balances and, when permitted, product names. Adjustments and counts post through the inventory APIs. A decrease still requires a reason.

Delivery staff see assigned jobs. Managers can assign a staff member. Complete, fail, and return use the existing delivery APIs. Complete can store a proof note.

POS-lite was not added. Phase 16 did not approve a mobile POS. Cashiers still sell on the website.

No Socket.IO or notifications were added.

## Database/API changes

No new collections and no new endpoints.

`GET /api/v1/access` documentation now says the staff mobile app also uses it to hide screens.

The website order fulfil button now sends `lineId`, which is the field the API already required.

## Testing performed

- `npm run typecheck` for backend, mobile, and website passed
- `npm test` — backend 49 tests, mobile 6 tests, website 2 tests
- Phone `89herkpjvg8lpbuo`: owner **Phase Sixteen Owner** opened the staff workspace for Phase Sixteen Shop. Open customer orders showed 1. Completed POS sales stayed 0. Order `ORD-000001` was pending pickup for PKR 120.00 and became confirmed. Stock showed Green Tea `TEA-16`, on hand 8, reserved 1, available 7. Cashier **Cashier Two** saw sales, payments, and receivables only. Order queue, stock lookup, and delivery tasks were hidden

## Delivered

- Role-based staff mobile screens in `apps/mobile`
- Manual checks in [docs/manual-testing.md](manual-testing.md)

## Remaining / known issues

- Mobile POS was not approved for this phase
- Delivery proof images can still be uploaded from the website; the phone records a proof note
- Notifications are Phase 17
- Android emulator still exits during or after app launch
- iOS runtime still needs a Mac
- Local tax and invoice review is still required before any legal compliance claim

## Next recommended phase

Phase 17 — Socket.IO, tenant rooms, outbox, in-app and push notifications.
