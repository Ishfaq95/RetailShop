# Requirements interpretation

## Product

A multi-tenant retail SaaS platform. Independent businesses operate shops. Customers can shop at many businesses. Owners must see reliable stock and money whether a sale came from POS or an online order.

## Application surfaces

1. **Owner/staff web** — administration, catalogue, inventory, purchasing, POS, orders, accounting, reports, settings
2. **Customer mobile** — discover a shop, browse, cart, order, pay, track on Android and iOS
3. **Owner/staff mobile** — operational subset in the same React Native app, gated by role and permission, on Android and iOS

## Functional modules

| Module | Responsibility |
|---|---|
| Auth and sessions | Global identity, password hashing, JWT access + rotating refresh |
| Platform admin | Business status, later subscriptions; separate from shop operations |
| Businesses and onboarding | Create business, owner membership, initial branch, unique slug |
| Memberships, roles, permissions | RBAC with permission keys, branch scope |
| Branches and transfers | Multi-branch ready; auditable stock transfers |
| Catalogue, units, pricing | General retail products, variants, conversions, price history |
| Inventory | On-hand, reserved, available; immutable movement ledger |
| Reservations | Atomic hold on order submit; expiry, release, consume |
| Purchasing | Suppliers, POs, partial receipts, payments, returns |
| POS / sales | Server-priced sales, mixed payments, credit, returns |
| Online orders | Business-specific cart, pickup/delivery, fulfilment |
| Customers, wallet, receivables | Global customer; business-specific wallet and credit kept separate |
| Payments and refunds | Manual methods plus JazzCash and Easypaisa hosted checkout |
| Delivery | Manual pickup and delivery operations |
| Expenses and cash | Categories, cash sessions, branch cash |
| Accounting | Double-entry journals, posting matrix, financial statements |
| Reports | Posted/fulfilled data; no double counting |
| Events and notifications | Designed in Phase 1; implemented in Phase 17 |
| Files and audit | Tenant-scoped uploads; sensitive-action audit trail |

## Roles

| Role | Typical access |
|---|---|
| Platform administrator | Platform namespace only; no silent access to shop ledgers |
| Business owner | Full business administration within platform limits |
| Business manager | Broad operations except owner-only controls |
| Staff / cashier | POS, assigned-branch sales, limited customer lookup |
| Inventory / purchase staff | Catalogue stock, purchases, receipts, adjustments if permitted |
| Accountant | Journals, expenses, financial reports; limited operational mutation |
| Delivery staff | Assigned deliveries and status updates |
| Customer | Own profile, carts, orders, payments for shops they use |

Authorization uses permission keys. Code must not scatter role-name checks. Owners may customize staff roles within platform limits.

## Main workflows

1. Register a business → owner membership → initial branch → unique shop slug / QR URL
2. Create catalogue, units, prices, and opening stock
3. Create a purchase order → receive goods partially or fully → stock and supplier ledger update
4. POS sale → server calculates totals → payment or credit → fulfilment posts revenue and COGS
5. Customer opens shop URL → cart for that business only → submit order → atomic reservation
6. Staff confirm, process, fulfil, or reject; cancel/expiry releases reservation once
7. Wallet top-up increases a liability; unpaid sale increases a receivable; balances stay separate
8. Returns, damage, transfers, and refunds create reversal or correction records
9. Reports read posted ledgers and state whether pending documents are included

## Critical scenarios

Section 22 of the master requirements is the acceptance catalogue. Highest-risk cases:

- Last-item concurrent orders
- Exactly-once reservation release
- Confirmed orders do not auto-expire
- Partial fulfilment keeps stock, revenue, COGS, and payment consistent
- Wallet advance and credit receivable remain separate
- Duplicate gateway webhooks
- Cross-tenant and cross-branch denial
- Later: socket isolation and notification retry without losing the committed transaction
- Report reconciliation to posted ledgers

## Out of scope until approved

- SMS, email, push, storage, or delivery providers
- Per-shop JazzCash and Easypaisa merchant accounts for later resale
- SaaS subscription billing
- Multi-vendor checkout
- Claiming legal tax/invoice compliance
- Full Socket.IO and notification platform before Phase 17
