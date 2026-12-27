# Backend modules and responsibilities

## Module map

| Module | Owns | Depends on |
|---|---|---|
| `auth` | Users, password hashes, sessions, refresh rotation | — |
| `platform` | Business status, platform admin users, later plans | `auth`, `businesses` |
| `businesses` | Business profile, slug, settings, onboarding | `auth`, `memberships`, `branches` |
| `memberships` | User-business membership and branch scope | `auth`, `businesses` |
| `rbac` | Roles, permission catalogue, assignment | `memberships` |
| `branches` | Branch records and settings | `businesses` |
| `catalog` | Categories, products, variants, units, prices | `businesses`, `rbac` |
| `inventory` | Balances, movements, reservations, counts, transfers | `catalog`, `branches` |
| `purchasing` | Suppliers, POs, receipts, supplier payments/returns | `inventory`, `catalog` |
| `sales` | POS sales, sale returns, receipts | `inventory`, `customers`, `payments` |
| `orders` | Online orders, status history, fulfilment | `inventory`, `sales`, `customers` |
| `customers` | Global customers and business profiles | `auth`, `businesses` |
| `wallets` | Wallet ledger and available balance | `customers` |
| `payments` | Payment records, refunds, webhook inbox | `orders`, `sales`, `wallets` |
| `delivery` | Pickup/delivery jobs and assignment | `orders`, `branches` |
| `expenses` | Expense categories and entries | `branches`, `accounting` |
| `accounting` | Chart of accounts, journals, statements | Posted source documents |
| `reports` | Read models over posted data | Ledgers and posted documents |
| `files` | Upload metadata and access checks | Tenant context |
| `audit` | Sensitive action log | All mutating modules |
| `events` | Outbox write API; Phase 17 publishers | Domain transactions |

## Service rules

- Controllers do not update stock or money directly.
- Inventory is the only writer of `stockBalances` and `stockMovements`.
- Accounting is the only writer of `journalEntries`.
- Wallets and customer receivables use separate services and collections.
- Payments never trust client success claims.
- Reports never recompute profit from raw sales-minus-purchases.

## State machines

### Order status

`pending` → `confirmed` → `processing` → `ready_for_pickup` or `out_for_delivery` → `partially_fulfilled` → `completed`

Terminal or alternate: `cancelled`, `rejected`, `expired`

`draft` is unused unless a later saved-cart checkout needs it.

Confirmed, processing, ready, out-for-delivery, and partially fulfilled orders do not auto-expire.

### Payment status

`unpaid` → `pending` → `partially_paid` → `paid`

Alternate: `failed`, `refunded`, `partially_refunded`

Order status and payment status change independently.

### Reservation status

`active` → `consumed` | `released` | `expired`

A reservation line may be partially consumed. Remaining quantity stays `active` or is released according to order state.

## Domain events emitted by services

Services record outbox events after successful state changes. Phase 2–16 persist the outbox and expose an internal publisher interface. They do not open sockets or send push messages.

See [events-and-notifications.md](events-and-notifications.md).
