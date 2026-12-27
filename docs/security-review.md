# Security review — Phase 19

This is a development review of the current codebase. It is not a penetration-test certificate and it does not claim production readiness.

## What was checked

- Authentication and session handling
- Tenant and branch isolation
- Public and webhook abuse protection
- File upload validation
- Suspended-business access
- Secret handling in logs and clients

## Findings fixed in this phase

| Finding | Risk | Fix |
|---|---|---|
| Background expiry released stock but left pending orders open | Stock and order status could disagree | The worker now expires due reservations, then marks matching pending orders expired |
| Staff expiry closed pending orders for every shop | Cross-tenant write | Staff expiry now scopes order expiry to the current business |
| Uploads trusted the client `Content-Type` | A non-image file could be stored as an image | Uploads must match JPEG, PNG, WebP, or PDF magic bytes |
| Access tokens accepted any JWT algorithm the library allowed | Token forgery risk | Sign and verify are pinned to HS256 |
| Public catalogue and webhooks had no rate limit | Abuse of unauthenticated endpoints | Public and webhook limiters were added |
| Website login wrote tokens without updating React state | A successful login could leave the owner on the sign-in screen | Token save/clear now notifies the app |

## Controls already in place

- Passwords hashed with bcrypt; refresh tokens stored hashed
- JWT contains only user id and session id
- Tenant context comes from the server session, not a client `businessId`
- Helmet, CORS allow-list, auth rate limit, 1 MB JSON limit
- Payment webhooks require HMAC verification and are idempotent
- Product files are served through authorized or public catalogue routes
- Production password-reset responses do not include the reset token

## Remaining / not claimed

- Live JazzCash or Easypaisa payment still needs merchant credentials and public return URLs
- Push, email, and SMS providers are still unselected
- Object storage is still local disk
- Privacy export, account deletion, and retention rules are planned, not built
- Local tax and invoice review is still required before any legal compliance claim
- iOS runtime still needs a Mac
