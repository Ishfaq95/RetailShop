# Permission catalogue

Handlers check permission keys, not role names. Roles are bundles of keys. Owners may create custom roles within platform limits.

## Platform

- `platform.businesses.read`
- `platform.businesses.suspend`
- `platform.admins.manage`

## Business administration

- `business.settings.read`
- `business.settings.update`
- `business.branches.manage`
- `staff.read`
- `staff.manage`
- `roles.manage`

## Catalogue and inventory

- `catalog.read`
- `catalog.manage`
- `prices.manage`
- `inventory.read`
- `inventory.adjust`
- `inventory.count`
- `inventory.transfer`

## Purchasing

- `suppliers.manage`
- `purchases.read`
- `purchases.manage`
- `purchases.receive`
- `purchases.pay`

## Sales and orders

- `pos.sell`
- `sales.read`
- `sales.return`
- `orders.read`
- `orders.manage`
- `orders.fulfil`

## Customers and money

- `customers.read`
- `customers.manage`
- `wallet.read`
- `wallet.topup`
- `wallet.adjust`
- `payments.read`
- `payments.record`
- `payments.refund`

## Delivery, cash, accounting

- `delivery.read`
- `delivery.manage`
- `delivery.update_assigned`
- `expenses.manage`
- `cash.session.manage`
- `accounting.read`
- `accounting.post`
- `reports.operational`
- `reports.financial`
- `audit.read`

## Default role bundles

| Role | Intent |
|---|---|
| Owner | All business permissions |
| Manager | Operations and staff except owner-only settings if later restricted |
| Cashier | POS, sales read, customer orders and delivery, customer read and add, wallet read and top-up, payment record |
| Inventory | Catalogue read, inventory, purchases receive |
| Accountant | Accounting, expenses, financial reports, payment read |
| Delivery | Assigned delivery read/update |
| Customer | No staff keys; customer APIs only |

Exact default bundles can be tightened in Phase 4, but the key list above is the authorization vocabulary.
