# Tenant and branch isolation

## Identity model

- `User` is global. Email and phone identify a person across the platform.
- Access to a business exists only through an active `Membership`.
- A user may belong to many businesses with different roles and branch scopes.
- A customer is a global user with per-business `CustomerBusinessProfile` records.
- Platform administrators are not implicit members of every business.

## Request context

Every authenticated business request builds a server-side context:

```text
{
  userId,
  sessionId,
  businessId,          // from membership, not from the body
  allowedBranchIds,    // from membership
  permissions,         // resolved from roles
  actorType            // staff | customer | platform
}
```

Rules:

- JWT contains `userId` and `sessionId` only, plus token metadata. It does not grant a client-chosen tenant.
- `businessId` in a JSON body or query is ignored for authorization. At most it may be used as a hint that must match the resolved context.
- `branchId` must be in `allowedBranchIds` unless the permission is business-wide and the operation is not branch-mutating.
- Customer catalogue reads resolve the business from the public shop slug, then apply that business status and visibility settings.
- Customer wallet, ledger, cart, and orders are always keyed by `customerId + businessId`.

## Query enforcement

Every business-owned read or write includes `businessId` from context:

```text
Model.find({ _id: id, businessId: ctx.businessId })
```

Branch-scoped collections also include `branchId` when the operation is branch-specific: stock, reservations, receipts, sales, cash sessions, deliveries.

A missing tenant predicate is a defect, not a convenience.

## Route namespaces

| Namespace | Who | Tenant rule |
|---|---|---|
| `/api/v1/auth` | Public / session | No business data |
| `/api/v1/platform` | Platform admin | Separate admin authorization; audited |
| `/api/v1/public/shops` | Public / customer | List active shops only; hide owner, staff, cost, and ledger data |
| `/api/v1/public/shops/:slug` | Public / customer | Resolve slug; expose only public catalogue fields |
| `/api/v1/customer/*` | Customer | Own records; business from slug or order ownership |
| `/api/v1/*` operational | Staff | Active membership required |

Platform routes must not become a back door into shop ledgers. Support access, if added later, is explicit and audited.

## Onboarding transaction

Business registration creates, in one transaction:

1. Business with unique slug
2. Owner membership
3. Initial branch
4. Default roles from platform templates
5. Default chart of accounts (when accounting module exists; until then, reserve the hook)

If any step fails, nothing is committed.

## Suspension

If `business.status` is `suspended` or `cancelled`:

- Staff operational writes are rejected
- Customer checkout is rejected
- Historical records remain readable to authorized staff according to platform policy
- Financial and stock ledgers are not deleted or rewritten

## Isolation tests required from the first protected modules

1. Staff of business A cannot read or write business B records by id
2. Staff limited to branch 1 cannot mutate branch 2 stock, sales, or cash
3. Forged `businessId` in the body does not change the tenant
4. Customer A cannot read customer B orders or wallet
5. Public catalogue never returns cost, supplier, or internal notes
6. Platform admin token cannot call operational POS routes without an explicit later support design

## Socket isolation (Phase 17)

Socket auth uses the same session. Room joins are authorized server-side. See [events-and-notifications.md](events-and-notifications.md).
