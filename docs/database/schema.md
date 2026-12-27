# Database schema

MongoDB replica set. Mongoose in Phase 2+. This document is the design contract, not a migration.

## Conventions

- `_id`: ObjectId
- Tenant fields: `businessId`, and `branchId` where the record is branch-scoped
- Timestamps: `createdAt`, `updatedAt` in UTC
- Actors: `createdBy`, `updatedBy` where a user action exists
- Money: integer paisa (`amountMinor`) plus `currency`
- Quantity: Decimal128 plus `unitId`
- Soft operational flags such as `active` are allowed; posted ledgers are never deleted
- Status fields use the enums in [modules.md](../architecture/modules.md)

## Identity and tenancy

### `users`
- `email` unique sparse
- `phone` unique sparse
- `passwordHash`
- `name`
- `status`: `active` | `disabled`
- `platformRole`: `none` | `platform_admin`

### `sessions`
- `userId`
- `refreshTokenHash`
- `deviceInfo`
- `expiresAt`
- `revokedAt`
- `replacedBySessionId`

### `businesses`
- `name`
- `slug` unique
- `status`: `trial` | `active` | `past_due` | `suspended` | `cancelled` (subscription states reserved; default `active`. Shops are not charged a SaaS subscription)
- `settings.currency` default `PKR`
- `settings.timezone` default `Asia/Karachi`
- `settings.reservationMinutes` default `30`
- `settings.stockVisibility`: `exact` | `in_stock_out` | `availability`
- `settings.allowNegativeStock` default `false`
- `settings.tax`
- `settings.invoice`
- `settings.paymentMethods`
- `settings.delivery.pickupEnabled` default `true`
- `settings.delivery.deliveryEnabled` default `true`
- `settings.delivery.feeMinor` default `0`
- `settings.delivery.freeAboveMinor` optional waiver threshold

### `memberships`
- `userId`, `businessId` unique together
- `roleIds`
- `branchIds` empty means all branches only if the role grants business-wide access
- `status`: `invited` | `active` | `disabled`

### `roles`
- `businessId` null for platform templates
- `name`
- `permissionKeys`
- `isSystem`

### `branches`
- `businessId`
- `name`
- `code`
- `address`
- `status`

## Catalogue

### `categories`
- `businessId`, `parentId`, `name`, `sortOrder`, `active`

### `units`
- `businessId`
- `name`, `code`
- `dimension`: `count` | `weight` | `volume` | `length` | `other`
- `precision`

### `unitConversions`
- `businessId`
- `fromUnitId`, `toUnitId`
- `factor` Decimal128
- Unique `(businessId, fromUnitId, toUnitId)`

### `products`
- `businessId`
- `name`, `description`
- `categoryId`
- `baseUnitId`, `saleUnitId`, `purchaseUnitId`
- `trackInventory`
- `customerVisible`, `active`
- `images`
- `taxClass`

### `productVariants`
- `businessId`, `productId`
- `sku` unique per business
- `barcode` unique per business when present
- `options` such as size/colour
- `defaultPriceMinor`
- `lowStockThreshold`
- `active`

### `priceHistory`
- `businessId`, `variantId`, `branchId` optional
- `priceMinor`
- `effectiveFrom`, `effectiveTo`
- `changedBy`

### `branchPriceOverrides`
- Unique `(businessId, branchId, variantId)`
- `priceMinor`

## Inventory

### `stockBalances`
- Unique `(businessId, branchId, variantId)`
- `onHand`, `reserved`, `available`
- `avgCostMinor` per base unit
- `version` for optimistic checks if needed beside transactions

### `stockMovements`
Immutable. See [ledgers.md](ledgers.md).

### `stockReservations`
- `businessId`, `branchId`, `orderId`, `orderLineId`, `variantId`
- `quantity`, `consumedQuantity`, `releasedQuantity`
- `status`
- `expiresAt` only while the parent order is pending
- `idempotencyKey`

### `stockCounts` / `stockCountLines`
- Count header: branch, status, countedBy
- Lines: variant, system qty, counted qty, variance
- Posting a count writes adjustment movements; it does not overwrite balances silently

### `stockTransfers`
- `fromBranchId`, `toBranchId`
- Lines and quantities
- Status: `draft` | `in_transit` | `completed` | `cancelled`
- Transfer-out and transfer-in movements

## Purchasing

### `suppliers`
- `businessId`, contacts, `openingBalanceMinor`, `active`

### `supplierLedger`
Immutable payable entries.

### `purchaseOrders`
- Supplier, branch, lines, totals, status
- Creating a PO does not change stock

### `goodsReceipts`
- PO reference optional for direct purchase
- Received quantities only
- Posts stock and inventory asset

### `purchasePayments`
- Supplier, amount, method, allocations

### `supplierReturns`
- Receipt/PO reference, quantities, disposition

## Sales and orders

### `sales`
- `source`: `pos` | `online`
- Branch, cashier, optional customer
- Totals computed server-side
- Payment status separate from fulfilment status

### `saleLines`
- Variant, qty, unit, price, discount, tax, fulfilled qty, posted qty

### `saleReturns`
- Original sale, lines, disposition `restock` | `damage`

### `orders`
- Customer, business, branch
- Fulfilment type `pickup` | `delivery`
- Order status and payment status
- `postedMinor`, `paidMinor`, `refundedMinor`
- Reservation expiry timestamp while pending

### `orderLines`
- Requested, reserved, fulfilled, cancelled quantities

### `orderStatusHistory`
- From, to, actor, reason, timestamp

### `deliveries`
- Order, branch, type `pickup` | `delivery`
- Method `pickup` | `staff` | `courier`
- Assignment, courier details, fee, proof, fail/return reason
- Status history

### `carts`
- Unique `(customerId, businessId)`
- `branchId` optional
- Lines

## Customers and money

### `customerBusinessProfiles`
- Unique `(customerId, businessId)`
- Local name/notes, receivable snapshot, wallet snapshot

### `customerLedger`
Receivable ledger. Not the wallet.

### `walletLedger`
Liability ledger. Business-specific.

### `payments`
- Links to sale or order and customer
- Method `cash` | `bank` | `card` | `wallet` | `other` | `gateway`
- Amount, refunded amount, status, reference, proof files
- Status `pending` | `paid` | `failed` | `reversed` | `refunded` | `partially_refunded`
- `idempotencyKey`

### `refunds`
- Original payment, amount, destination method or wallet
- Reason and `idempotencyKey`

### `paymentWebhookEvents`
- Unique `(provider, providerEventId)`
- Raw payload hash, processing status

## Accounting and cash

### `accounts`
- `businessId`, `code`, `name`, `type`, `isSystem`

### `journalEntries`
- Balanced debit/credit lines
- Source document type, id, and event key
- Reversal link

### `expenseCategories`
- Business name

### `expenses`
- Category, branch, cash or bank, amount, date, attachments

### `cashSessions`
- Branch, openedBy, opening float, counted cash, variance

### `cashMovements`
- Session, direction, reason, source document

## Platform ops and later notifications

### `auditLogs`
- Actor, business, action, entity, before/after summary, request id
- No secrets

### `idempotencyKeys`
- Unique `(businessId or user scope, key)`
- Request hash, response snapshot, expiry

### `files`
- Tenant, owner entity, storage key, mime, size, checksum

### `outboxEvents`
- `eventId` unique
- `businessId`, `type`, `payload`
- `status`: `pending` | `published` | `failed`
- `attempts`, `availableAt`, `lastError`

### `notifications`
- `eventId`, `userId`, `channel`: `in_app` | `push`
- Unique `(eventId, userId, channel)`
- Title, body, deep link, payload, `readAt`, delivery status, attempts

### `deviceTokens`
- `userId`, unique `token`, `platform`: `android` | `ios` | `web`

### `notificationPreferences`
- `userId`, optional `businessId`
- `inApp`, `push`

## Relationships

```mermaid
erDiagram
  users ||--o{ memberships : has
  businesses ||--o{ memberships : has
  businesses ||--o{ branches : has
  businesses ||--o{ products : owns
  products ||--o{ productVariants : has
  branches ||--o{ stockBalances : holds
  productVariants ||--o{ stockBalances : tracked
  orders ||--o{ stockReservations : reserves
  purchaseOrders ||--o{ goodsReceipts : receivedBy
  sales ||--o{ payments : paidBy
  customers ||--o{ customerBusinessProfiles : shopsAt
```

## Lifecycle

- Draft operational documents may be edited
- Posted receipts, sales fulfilments, payments, journals, and stock movements are immutable
- Corrections create reversal documents that reference the original
- Suspended businesses keep all records
