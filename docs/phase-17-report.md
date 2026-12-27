# Phase 17 — Socket.IO, outbox, and notifications

## What I accomplished

- Wrote durable outbox rows for order, payment, stock, delivery, sale, and cash changes
- Added a worker that publishes pending outbox events and retries failures
- Started Socket.IO with the same session authentication as HTTP
- Authorized user, business, branch, and order rooms on the server
- Added in-app notifications with read/unread, preferences, and device-token registration
- Used a sandbox push adapter in development and test because no live push provider is selected
- Added website and mobile notification inboxes that refetch HTTP after a live event
- Documented every new endpoint in Swagger

## Implementation details

Domain transactions insert `outboxEvents` with a unique `eventId`. Payloads carry ids, status, and timestamps. Clients treat sockets as a signal to reload HTTP records.

The worker runs in the API process. If Socket.IO or the push adapter fails, the business change stays committed and the outbox retries. Notification uniqueness is `eventId + userId + channel`.

Socket handshake accepts `auth.token` or a Bearer header. The server joins `user:{userId}` and authorized business rooms. A client may request `order:{orderId}`; the server accepts or rejects that join. Customers cannot join another customer’s order room. Business A sockets do not receive business B events.

No FCM, APNs provider, email, or SMS provider was selected. Development and test use a sandbox push adapter. Production stays unconfigured until a provider is approved. Device tokens can still be registered. Live mobile push remains pending.

iOS now has the `aps-environment` entitlement placeholder and `remote-notification` background mode. `GoogleService-Info.plist` was not added. The APNs key is not in the repo.

## Database/API changes

Collections: `outboxEvents`, `notifications`, `deviceTokens`, `notificationPreferences`.

- `GET /api/v1/notifications`
- `GET /api/v1/notifications/unread-count`
- `POST /api/v1/notifications/:id/read`
- `POST /api/v1/notifications/read-all`
- `GET /api/v1/notification-preferences`
- `PUT /api/v1/notification-preferences`
- `POST /api/v1/devices`
- `DELETE /api/v1/devices`
- Socket.IO at `/socket.io`

## Testing performed

- `npm run typecheck` for backend, mobile, and website passed
- `npm test` — backend 53 tests, mobile 6 tests, website 2 tests
- Isolation tests: Business A sockets did not receive Business B events; a customer could not join another customer's order room
- Live API: customer order `ORD-000003` created in-app notifications for Phase Sixteen Owner and the customer
- Website: owner inbox showed **New order**, mark read worked, and `ORD-000004` appeared on the open Notifications page without a manual reload
- Orders page still listed the pending PKR 120.00 orders
- USB phone `89herkpjvg8lpbuo` was not attached during this close-out, so the mobile inbox was not rechecked on device

## Delivered

- Outbox, Socket.IO rooms, in-app inbox, sandbox push, Swagger, website and mobile notification screens

## Remaining / known issues

- Live FCM/APNs delivery waits for an approved push provider
- Email and SMS stay unused until providers and use cases are approved
- iOS runtime still needs a Mac
- Local tax and invoice review is still required before any legal compliance claim

## Next recommended phase

Phase 18 — performance, accessibility, localization, UX refinement. Do not start it until this phase is accepted.
