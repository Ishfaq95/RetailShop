# Indexes and unique constraints

Every tenant-owned collection includes `businessId` in its primary lookup indexes.

## Unique constraints

| Collection | Unique key |
|---|---|
| `users` | sparse `email`; sparse `phone` |
| `businesses` | `slug` |
| `memberships` | `(userId, businessId)` |
| `productVariants` | `(businessId, sku)`; unique `(businessId, barcode)` only when barcode is a non-empty string |
| `unitConversions` | `(businessId, fromUnitId, toUnitId)` |
| `branchPriceOverrides` | `(businessId, branchId, variantId)` |
| `stockBalances` | `(businessId, branchId, variantId)` |
| `carts` | `(customerId, businessId)` |
| `customerBusinessProfiles` | `(customerId, businessId)` |
| `payments` | partial unique `(businessId, idempotencyKey)` |
| `refunds` | partial unique `(businessId, idempotencyKey)` |
| `paymentWebhookEvents` | `(provider, providerEventId)` |
| `idempotencyKeys` | `(scope, key)` |
| `outboxEvents` | `eventId` |
| `notifications` | `(eventId, userId, channel)` |
| `deviceTokens` | `token` |
| `notificationPreferences` | `(userId, businessId)` |
| `accounts` | `(businessId, code)` |
| `journalEntries` | `(businessId, sourceType, sourceId, eventKey)` |
| `expenseCategories` | `(businessId, name)` |
| `cashSessions` | partial unique `(businessId, branchId)` where status is `open` |
| `cashMovements` | `(businessId, sourceType, sourceId)` |

## Query indexes

| Collection | Index | Why |
|---|---|---|
| `sessions` | `(userId, revokedAt, expiresAt)` | Session lookup and cleanup |
| `memberships` | `(businessId, status)` | Staff lists |
| `branches` | `(businessId, status)` | Branch lists |
| `products` | `(businessId, categoryId, active)` | Catalogue browse |
| `products` | `(businessId, name)` | Catalogue name sort and search |
| `productVariants` | `(businessId, productId, active)` | Variant load |
| `priceHistory` | `(businessId, variantId, effectiveFrom)` | Price as-of |
| `stockBalances` | `(businessId, branchId, available)` | Low/available stock |
| `stockMovements` | `(businessId, branchId, variantId, createdAt)` | Movement history |
| `stockMovements` | `(businessId, sourceType, sourceId)` | Trace a document |
| `stockReservations` | `(status, expiresAt)` | Expiry worker |
| `stockReservations` | `(businessId, orderId)` | Order reservation load |
| `purchaseOrders` | `(businessId, supplierId, status, createdAt)` | Purchasing lists |
| `goodsReceipts` | `(businessId, branchId, createdAt)` | Receipt history |
| `sales` | `(businessId, branchId, createdAt)` | Sales reports |
| `sales` | `(businessId, source, createdAt)` | Manual vs online |
| `orders` | `(businessId, branchId, status, createdAt)` | Order queue |
| `orders` | `(customerId, businessId, createdAt)` | Customer history |
| `deliveries` | unique `(businessId, orderId)` | One job per order |
| `deliveries` | `(businessId, status, createdAt)` | Delivery queue |
| `deliveries` | `(businessId, assignedMembershipId, status)` | Assigned rider jobs |
| `payments` | `(businessId, createdAt)` | Collections |
| `payments` | `(businessId, orderId, createdAt)` | Order payments |
| `payments` | `(businessId, saleId, createdAt)` | Sale payments |
| `refunds` | `(businessId, paymentId, createdAt)` | Refunds for one payment |
| `customerLedger` | `(businessId, customerId, createdAt)` | Statements |
| `walletLedger` | `(businessId, customerId, createdAt)` | Wallet statements |
| `supplierLedger` | `(businessId, supplierId, createdAt)` | Supplier statements |
| `journalEntries` | `(businessId, postedAt)` | Financial reports |
| `journalLines` | `(businessId, accountId, postedAt)` | Account activity |
| `auditLogs` | `(businessId, createdAt)` | Audit review |
| `outboxEvents` | `(status, availableAt)` | Publisher worker |
| `notifications` | `(userId, createdAt)` | Inbox list |
| `files` | `(businessId, ownerType, ownerId)` | Attachment lookup |

## Reservation expiry

A MongoDB TTL index must not delete reservation documents. Expiry is a worker that:

1. Finds `pending` orders whose `expiresAt` has passed
2. In a transaction, marks the order `expired` only if it is still `pending`
3. Releases active reservations exactly once
4. Writes stock movements/balance updates and an outbox event

Confirmed or later statuses are excluded by the status predicate.

## Text search

Catalogue list search uses a case-insensitive name or SKU match with the `(businessId, name)` and `(businessId, sku)` indexes. A MongoDB text index is still optional.
