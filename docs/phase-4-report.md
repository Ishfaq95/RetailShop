# Phase 4 — Roles, permissions, staff management, and authorization tests

## What I accomplished

- Added default business roles: Owner, Manager, Cashier, Inventory, Accountant, and Delivery
- Added custom role creation limited to business permissions
- Added staff invite, accept, list, and membership update
- Enforced branch limits so staff assigned to one branch cannot update another branch
- Added authorization tests for cashier denial, branch denial, and foreign role rejection

## Implementation details

- Authorization checks permission keys, not role names
- New businesses receive the default roles automatically
- Existing businesses receive missing default roles the first time roles are listed
- Staff invite creates an invited membership and an invite token
- Email/SMS is still not sent. In development the invite response includes `inviteToken`
- A new invited user must set a password when accepting
- The Owner role cannot be edited
- The last active owner cannot be disabled
- A role from another business cannot be assigned

## Database/API changes

Collection:

- `staffinvites`

Endpoints:

- `GET /api/v1/staff`
- `POST /api/v1/staff`
- `POST /api/v1/staff/accept`
- `PATCH /api/v1/staff/:membershipId`
- `GET /api/v1/roles`
- `POST /api/v1/roles`
- `PATCH /api/v1/roles/:roleId`

## Testing performed

- `npm run typecheck` passed
- `npm test` — 10 tests passed
- Live smoke test: created a shop, listed 6 default roles, invited a cashier, and received an invite token

## Delivered

- Staff and role APIs
- Manual checks in [docs/manual-testing.md](manual-testing.md)

## Remaining / known issues

- No website or mobile staff screens yet
- Invite delivery waits for an email/SMS provider
- Product, inventory, POS, and order features are still pending

## Next recommended phase

Phase 5 — products, categories, variants, units, conversions, and pricing.
