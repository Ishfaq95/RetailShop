# Socket and notification design

This capability is mandatory. Phase 17 implemented sockets, rooms, the outbox worker, in-app notifications, and a sandbox push adapter. No live FCM or APNs provider is selected.

## Principles

- The database is the source of truth
- Sockets and push are delivery mechanisms
- A committed order or payment change must not be lost if a socket or provider is down
- Retries must not create duplicate user-visible notifications
- One business never receives another business’s events

## Event catalogue

| Event | When | Audience |
|---|---|---|
| `order.created` | Customer order submitted | Business staff with order permission; creating customer |
| `order.status_changed` | Accept, reject, process, cancel, expire | Same, plus assigned delivery staff when relevant |
| `order.ready` | Ready for pickup | Customer and branch staff |
| `order.out_for_delivery` | Delivery started | Customer and assigned staff |
| `order.delivered` | Completed delivery or pickup | Customer and branch staff |
| `payment.status_changed` | Payment posted, failed, refunded | Customer and finance-permitted staff |
| `stock.changed` | Balance changed after a committed movement | Branch staff with inventory permission; optional catalogue refresh |
| `dashboard.counters_changed` | Aggregates that staff dashboards show | Business staff with dashboard permission |
| `staff.operational_update` | Assignment or cash-session events | Targeted staff user |

Payloads carry ids, status, and timestamps. They do not carry full payment instruments, password data, or unnecessary personal details. Clients refetch authoritative records after an event.

## Room strategy

| Room | Members |
|---|---|
| `user:{userId}` | That authenticated user |
| `business:{businessId}` | Active members of that business with relevant permissions |
| `business:{businessId}:branch:{branchId}` | Members allowed on that branch |
| `order:{orderId}` | Owning customer and authorized staff of that order’s business |

Join rules:

- Authenticate the socket with the same session model as HTTP
- Resolve membership server-side
- Ignore client-supplied tenant ids except as a requested room that the server accepts or rejects
- Customers join only their user room and their own order rooms

## Outbox and retry

On every important state change, the domain transaction inserts an `outboxEvents` document:

- `eventId` unique
- `businessId`
- `type`
- `payload`
- `status`: `pending` | `published` | `failed`
- `attempts`
- `availableAt`
- `createdAt`

A worker publishes pending events. Notification creation uses `eventId + userId + channel` as a uniqueness key so retries do not duplicate.

If Socket.IO or a provider is unavailable, the business transaction stays committed and the outbox retries.

## Notification model (Phase 17)

- In-app notifications with read/unread
- Push to registered device tokens on Android and iOS; iOS delivery requires APNs even if FCM is the cross-platform provider
- Email/SMS only if providers and use cases are approved
- Preferences per user and business where relevant
- Templates ready for later localization
- Deep links to the order or screen
- Failure tracking and retry

## Phase timing

- Phase 1: this design, collection shapes, adapter interfaces
- Phases 2–16: domain APIs without Socket.IO or the notification inbox
- Phase 17: outbox writes, sockets, rooms, worker, in-app notifications, sandbox push, retries, isolation tests. Live FCM/APNs waits for provider approval

## Security tests for Phase 17

- Business A sockets never receive business B events
- A customer cannot join another customer’s order room
- Reconnect requires a fresh authorized snapshot from HTTP, not trust in missed socket messages
