# API endpoint groups

Contracts below are the Phase 1 plan. Paths may be refined in implementation if the envelope, auth, and tenant rules stay the same.

## Auth

| Method | Path | Notes |
|---|---|---|
| POST | `/auth/register` | Customer or owner signup identity |
| POST | `/auth/login` | Email/phone + password |
| POST | `/auth/refresh` | Rotate refresh token |
| POST | `/auth/logout` | Revoke session |
| POST | `/auth/password/forgot` | Sends a 6-digit OTP to the account Gmail address |
| POST | `/auth/password/reset` | Email + OTP + new password |
| GET | `/auth/me` | User, memberships, customer flag |

## Platform

| Method | Path | Notes |
|---|---|---|
| GET | `/platform/businesses` | Admin list |
| POST | `/platform/businesses/:id/suspend` | Status change; records retained |

## Businesses, staff, branches

| Method | Path | Notes |
|---|---|---|
| POST | `/businesses` | Onboarding transaction |
| GET | `/businesses/current` | Active business |
| PATCH | `/businesses/current/settings` | Configurable settings |
| POST | `/businesses/current/switch` | Switch active membership |
| GET/POST | `/staff` | List / invite |
| PATCH | `/staff/:membershipId` | Roles, branches, status |
| GET/POST | `/roles` | Role management |
| GET/POST | `/branches` | Branch foundation |
| PATCH | `/branches/:id` | Update branch |

## Catalogue

| Method | Path | Notes |
|---|---|---|
| CRUD | `/categories` | Business scoped |
| CRUD | `/products` | Includes variants. List supports `page`, `limit`, and `q` name/SKU search |
| CRUD | `/units` | Units and conversions |
| GET/POST | `/prices` | Defaults, overrides, history |

## Inventory

| Method | Path | Notes |
|---|---|---|
| GET | `/inventory/balances` | On-hand, reserved, available |
| GET | `/inventory/movements` | Ledger |
| POST | `/inventory/adjustments` | Reason required on decrease |
| POST | `/inventory/counts` | Reconciliation |
| POST | `/inventory/transfers` | Branch transfer |
| GET | `/inventory/reservations` | Staff view |
| POST | `/inventory/reservations` | Hold available stock |
| POST | `/inventory/reservations/expire` | Release due holds once |
| POST | `/inventory/reservations/:id/release` | Release remaining hold |
| POST | `/inventory/reservations/:id/consume` | Deduct fulfilled hold |

## Purchasing

| Method | Path | Notes |
|---|---|---|
| GET/POST | `/suppliers` | Profiles and opening balance |
| GET/PATCH | `/suppliers/:id` | Read or update a supplier |
| POST | `/suppliers/:id/adjustments` | Debit or credit adjustment |
| GET/POST | `/purchases` | PO or direct purchase |
| GET | `/purchases/:id` | Purchase detail and receipts |
| POST | `/purchases/:id/cancel` | Cancel an unreceived purchase |
| POST | `/purchases/:id/receipts` | Partial receive |
| GET/POST | `/purchases/:id/attachments` | Invoice files |
| POST | `/supplier-payments` | Full/partial/credit settlement |
| POST | `/supplier-returns` | Stock and payable |
| GET | `/suppliers/:id/statement` | Ledger |

## POS and sales

| Method | Path | Notes |
|---|---|---|
| POST | `/pos/sales` | Server prices lines; immediate handover; idempotent |
| GET | `/sales` | History. Supports `page` and `limit` |
| GET | `/sales/:id` | Detail and receipt data |
| POST | `/sales/:id/returns` | Disposition `restock` or `damage` |
| POST | `/sales/:id/cancel` | Reverse a sale that has no returns |

## Public shop and customer

| Method | Path | Notes |
|---|---|---|
| GET | `/public/shops` | Active shop directory for customer discovery. Search with `q` |
| GET | `/public/shops/:slug` | Public business profile, including id, branches, and tax |
| GET | `/public/shops/:slug/categories` | Active public categories |
| GET | `/public/shops/:slug/products` | Visibility-aware catalogue. Supports `page`, `limit`, and `q` |
| GET/PUT | `/customer/carts/:businessId` | One cart per business |
| POST | `/customer/orders` | Submit + reserve; idempotent |
| GET | `/customer/orders` | Own history. Supports `page` and `limit` |
| GET | `/customer/orders/:id` | Tracking |
| GET | `/customer/accounts` | Linked shops with wallet and receivable kept separate |
| GET | `/customer/businesses/:businessId/account` | Linked profile; wallet and receivable stay separate |

## Staff orders and delivery

| Method | Path | Notes |
|---|---|---|
| GET | `/orders` | Queue. Supports `page` and `limit` |
| GET | `/orders/:id` | Staff order detail and status history |
| POST | `/orders/:id/confirm` | Stops auto-expiry |
| POST | `/orders/:id/reject` | Release reservation |
| POST | `/orders/:id/status` | Process / ready / out for delivery |
| POST | `/orders/:id/fulfil` | Partial or full; idempotent |
| POST | `/orders/:id/cancel` | Release leftover reserved stock |
| GET/POST | `/deliveries` | List or create pickup/delivery jobs |
| GET | `/deliveries/assignees` | Active staff names for assignment |
| GET | `/deliveries/:id` | Job detail and status history |
| POST | `/deliveries/:id/assign` | Staff or manual courier; reassignment allowed |
| POST | `/deliveries/:id/complete` | Handover; partial quantities allowed |
| POST | `/deliveries/:id/fail` | Failed delivery; unfulfilled stock stays reserved |
| POST | `/deliveries/:id/return` | Return to shop after failure |
| POST | `/deliveries/:id/proof` | Proof image |
| GET | `/deliveries/:id/proof/:fileId` | Download proof |

## Customers, wallet, payments

| Method | Path | Notes |
|---|---|---|
| GET/POST | `/customers` | Business profiles. Receivable and wallet stay separate. List supports `page` and `limit` |
| GET/PATCH | `/customers/:id` | Read or update a customer |
| GET | `/customers/:id/statement` | Receivable ledger |
| GET | `/customers/:id/wallet` | Wallet ledger |
| POST | `/customers/:id/charges` | Increase receivable only |
| POST | `/customers/:id/payments` | Reduce receivable only |
| POST | `/customers/:id/adjustments` | Reasoned receivable adjustment |
| POST | `/wallets/topups` | Liability increase |
| POST | `/wallets/adjustments` | Authorized, reasoned |
| POST | `/wallets/spends` | Deduct wallet; cannot exceed available balance |
| GET/POST | `/payments` | List or record cash, bank, card, wallet, or other. List supports `page` and `limit` |
| POST | `/payments/intents` | Sandbox gateway intent; stays pending until webhook |
| GET | `/payments/:id` | Payment detail |
| POST | `/payments/:id/confirm` | Confirm a pending manual payment |
| POST | `/payments/:id/attachments` | Upload payment proof |
| GET | `/payments/:id/attachments/:fileId` | Download payment proof |
| GET/POST | `/refunds` | List refunds or refund an original payment |
| POST | `/webhooks/:provider` | Signature verification and idempotent processing |

## Expenses, cash, accounting, reports

| Method | Path | Notes |
|---|---|---|
| GET/POST | `/expense-categories` | Expense categories |
| GET/POST | `/expenses` | Record expenses; attachments allowed |
| POST | `/expenses/:id/attachments` | Upload expense proof |
| GET | `/cash-sessions` | Branch cash sessions |
| POST | `/cash-sessions/open` | Open one session per branch |
| POST | `/cash-sessions/:id/movements` | Cash-in or cash-out |
| POST | `/cash-sessions/:id/close` | Counted cash and variance |
| GET | `/accounts` | Chart of accounts |
| GET/POST | `/journals` | Read; manual post if permitted |
| GET | `/journals/:id` | Journal detail |
| POST | `/journals/:id/reverse` | Opposite journal; original stays |
| GET | `/access` | Current membership permissions and allowed branches |
| GET | `/dashboard` | Role-appropriate counters from posted and open records |
| GET | `/audit` | Sensitive action log. Requires `audit.read` |
| GET | `/reports/:reportKey` | Financial and operational posted-data reports |

## Notifications

| Method | Path | Notes |
|---|---|---|
| GET | `/notifications` | Signed-in user's in-app inbox. Supports `page` and `limit`. Copy is English |
| GET | `/notifications/unread-count` | Unread in-app count |
| POST | `/notifications/:id/read` | Mark one notification read |
| POST | `/notifications/read-all` | Mark all read |
| GET/PUT | `/notification-preferences` | In-app and push preferences |
| POST/DELETE | `/devices` | Register or remove a push token |
| Socket.IO | `/socket.io` | Authenticated rooms; clients refetch HTTP after events |

## Key request contracts

### Create POS sale

```json
{
  "branchId": "server-checked",
  "customerId": null,
  "lines": [{ "variantId": "...", "quantity": "2", "unitId": "...", "discountMinor": 0 }],
  "payments": [{ "method": "cash", "amountMinor": 150000 }]
}
```

Server ignores any client `total`. Response returns priced lines, totals, payment status, and receipt number.

### Submit customer order

```json
{
  "slug": "shop-slug",
  "branchId": "...",
  "fulfilmentType": "pickup",
  "paymentIntent": "cod",
  "lines": [{ "variantId": "...", "quantity": "1", "unitId": "..." }]
}
```

Success means order and reservations committed together. Failure with `INSUFFICIENT_STOCK` creates neither.

### Fulfil order

```json
{
  "lines": [{ "orderLineId": "...", "quantity": "1" }]
}
```

Posts stock, revenue, and COGS only for fulfilled quantities.
