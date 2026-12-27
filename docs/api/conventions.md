# API conventions

## Base

- Base path: `/api/v1`
- JSON request and response bodies
- HTTPS in deployed environments
- `X-Request-Id` accepted or generated; always returned

## Authentication

- Access token: short-lived JWT with `userId` and `sessionId`
- Refresh token: rotating, stored hashed in `sessions`
- Logout revokes the session
- Password reset is designed; email delivery waits for a mail provider and may use a development-only path later

Header:

```text
Authorization: Bearer <accessToken>
```

Active business is selected through a server-side session or membership switch endpoint, not by trusting a body field.

## Success envelope

```json
{
  "data": {},
  "meta": {
    "requestId": "..."
  }
}
```

List `meta`:

```json
{
  "page": 1,
  "limit": 20,
  "total": 135,
  "sort": "-createdAt"
}
```

## Error envelope

```json
{
  "error": {
    "code": "TENANT_FORBIDDEN",
    "message": "You do not have access to this business.",
    "details": [],
    "requestId": "..."
  }
}
```

Common codes: `VALIDATION_ERROR`, `UNAUTHENTICATED`, `FORBIDDEN`, `TENANT_FORBIDDEN`, `BRANCH_FORBIDDEN`, `NOT_FOUND`, `CONFLICT`, `INSUFFICIENT_STOCK`, `IDEMPOTENCY_CONFLICT`, `BUSINESS_SUSPENDED`, `RATE_LIMITED`.

HTTP status follows the code: 400 validation, 401 auth, 403 permission/tenant, 404 not found, 409 conflict/stock/idempotency, 429 rate limit.

## Pagination, filter, sort

- `page` and `limit`, default 20, max 100
- Filters are whitelisted per endpoint
- Sort fields are whitelisted
- Dates are ISO-8601 UTC

## Idempotency

Retryable writes accept:

```text
Idempotency-Key: <client-generated-key>
```

Same key + same request hash returns the original result. Same key + different hash returns `IDEMPOTENCY_CONFLICT`.

Required on: order submit, payment record, webhook apply, fulfilment, refund, reservation expiry worker actions.

## Authorization

- Public routes are explicit
- All other routes require authentication
- Staff routes require membership and permission
- Resource loaders always include tenant predicates

## Validation

- Request schemas live in `packages/shared` where clients also need them
- Unknown fields are stripped or rejected; default is reject for writes
- Server recalculates money fields

## Files

Uploads go through authenticated endpoints. Download checks tenant and permission. Public product images use unguessable or signed URLs later; they still must not leak private documents.

## Documentation

Every implemented endpoint must appear in Swagger at `/api/docs` before a phase is complete.

Each operation needs:

- A tag/group
- A title (`summary`)
- A description of what it does, who can call it, and any important rule
- Path or query parameters where used
- A request body example for POST and PATCH, except suspend which has no body
- Auth marked when a bearer token is required

`apps/backend/src/openapi/document.test.ts` fails if a listed implemented route is missing from OpenAPI. When a later phase adds an API, update both the OpenAPI document and that implemented-route list.
