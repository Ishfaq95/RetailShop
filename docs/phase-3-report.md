# Phase 3 — Platform admin, business onboarding, membership, and branch foundation

## What I accomplished

- Added business onboarding that creates the business, owner role, owner membership, and initial branch in one transaction
- Added unique shop slugs and a public shop profile endpoint for later QR/customer discovery
- Stored the active business on the server session and added a switch endpoint
- Added branch list/create/update scoped to the active business
- Added platform admin list and suspend, without deleting business records
- Enforced tenant isolation so one owner cannot update another business’s branch

## Implementation details

- JWT still contains only `userId` and `sessionId`. The active business comes from the session and membership, not from a trusted client body field.
- New users can create a business after login.
- Owner membership receives the default owner permission bundle. Staff invites and custom roles remain Phase 4.
- Suspended businesses keep their records. Owner writes such as creating a branch are blocked.
- Optional `PLATFORM_ADMIN_EMAIL` / `PLATFORM_ADMIN_PASSWORD` can bootstrap a local platform admin.
- No website or mobile screens were added.

## Database/API changes

Collections:

- `businesses`
- `memberships`
- `roles`
- `branches`
- `auditlogs`
- `sessions.activeBusinessId`

Endpoints:

- `POST /api/v1/businesses`
- `GET /api/v1/businesses/current`
- `PATCH /api/v1/businesses/current/settings`
- `POST /api/v1/businesses/current/switch`
- `GET /api/v1/branches`
- `POST /api/v1/branches`
- `PATCH /api/v1/branches/:id`
- `GET /api/v1/public/shops/:slug`
- `GET /api/v1/platform/businesses`
- `POST /api/v1/platform/businesses/:id/suspend`
- `GET /api/v1/auth/me` now returns real memberships

## Testing performed

- `npm run typecheck` passed
- `npm test` — 8 tests passed
- Live smoke test: register, onboard `phase-three-mart`, public shop lookup, branch list

## Delivered

- Onboarding, membership foundation, branches, public shop slug, platform suspend
- Manual checks in [docs/manual-testing.md](manual-testing.md)

## Remaining / known issues

- Staff management, invites, and custom roles are Phase 4
- Public shop currently returns profile only; catalogue starts in later phases
- QR image generation is not built; the slug/path is ready
- Website and mobile apps are still pending
- Platform admin bootstrap is optional and local-only unless you set the env vars

## Next recommended phase

Phase 4 — roles, permissions, staff management, and authorization tests.
