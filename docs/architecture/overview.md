# System architecture

## Purpose

Define application boundaries, runtime shape, module layout, and integration seams before any application code is written.

## Runtime shape

```mermaid
flowchart TB
  subgraph clients [Clients]
    WebApp[OwnerStaffWeb]
    MobileApp[ReactNativeApp]
  end
  subgraph api [Backend]
    HttpApi[ExpressAPI]
    AuthN[AuthAndSessions]
    Tenant[TenantBranchGuard]
    Domain[DomainServices]
    Outbox[DomainEventOutbox]
  end
  subgraph data [Data]
    Mongo[(MongoDB_ReplicaSet)]
    Files[StorageAdapter]
  end
  WebApp --> HttpApi
  MobileApp --> HttpApi
  HttpApi --> AuthN --> Tenant --> Domain
  Domain --> Mongo
  Domain --> Files
  Domain --> Outbox
```

- Web and mobile are API clients. They never hold gateway secrets or compute trusted totals.
- The API authenticates the user, resolves tenant/branch context from membership, then calls domain services.
- Domain services own transactions, ledgers, and authorization checks that depend on resource state.
- MongoDB is the source of truth. Files live behind a storage adapter.
- Domain events are written to an outbox in the same transaction as the business change. Socket.IO and notification delivery consume that outbox in Phase 17.

## Repository layout

```text
root/
  apps/
    web/          # React owner/staff portal
    mobile/       # React Native customer + staff experiences for Android and iOS
    backend/      # Express API and later worker
  packages/
    shared/       # Types, permission keys, money/qty helpers, Zod schemas, error codes
  docs/
    requirements/
    architecture/
    database/
    api/
    decisions/
  PRS.md
  README.md
  .env.example    # Phase 2
```

npm workspaces are the package manager. The monorepo is preferred because contracts, permissions, and tenant rules must stay aligned across three surfaces.

## Backend layers

1. **HTTP** — routing, auth middleware, request validation, response envelope
2. **Tenant context** — membership, active business, allowed branches, permission set
3. **Application services** — use cases such as submit order, receive goods, post fulfilment
4. **Domain** — stock math, pricing, posting rules, state machines
5. **Persistence** — Mongoose models, indexes, transactional repositories
6. **Adapters** — storage, payment, mail, SMS, push, later sockets

## Backend modules

`auth`, `platform`, `businesses`, `memberships`, `branches`, `rbac`, `catalog`, `inventory`, `purchasing`, `sales`, `orders`, `customers`, `wallets`, `payments`, `delivery`, `expenses`, `accounting`, `reports`, `files`, `audit`, `events`

Each module exposes services, not raw collection access from controllers.

## Shared package

`packages/shared` will contain:

- API error codes and envelope types
- Permission key constants
- Order and payment status enums
- Money and quantity types
- Zod schemas reused by clients and server
- Public catalogue DTOs that omit cost and internal notes

Server-only logic such as posting and reservation stays in the backend.

## Client architecture

### Web

- React, Vite, TypeScript, React Router
- TanStack Query for server state
- Redux Toolkit only for session, active business/branch, and POS draft state
- React Hook Form + Zod
- MUI for the admin component system
- Recharts for reports

### Mobile

- React Native CLI, TypeScript, React Navigation
- TanStack Query; Redux Toolkit for session and active experience
- One codebase, two navigators: customer and staff
- Android and iOS native projects are both first-class; see [ios-handoff.md](ios-handoff.md)
- Experience chosen after login from memberships and customer profile, not from a client-only role flag
- Current development OS is Windows; iOS compile, `pod install`, signing, and IPA export happen on Mac

## Cross-cutting rules

- Validate every request
- Consistent `{ data, meta }` / `{ error }` envelopes
- Pagination, filtering, and sorting on list endpoints
- Idempotency keys on retryable writes
- Structured logs with request id
- OpenAPI generated from route schemas
- No fake dashboard numbers or placeholder success paths

## Deployment shape

- API process, which currently also runs reservation expiry and outbox publish
- MongoDB replica set
- Local disk storage behind `STORAGE_DIR` until an object-storage provider is approved
- Static web hosting, with nginx as the reference proxy
- Android store builds and iOS IPA / App Store builds from the same React Native app
- Dockerfiles, compose, GitHub Actions, and runbooks from Phase 20. A production host is not selected yet

## What Phase 1 does not do

No Express app, Mongoose models, React screens, or environment files with secrets. Those begin in Phase 2 after approval.
