# Business rules

## Stock

- `available = onHand - reserved`
- Negative available or on-hand is rejected unless a future reviewed business setting enables it
- Purchase orders do not increase stock
- Goods receipts increase `onHand` for received quantities only
- Every stock change writes a movement in the same transaction as the balance update

## Reservations

- Order submit and reservation succeed or fail together
- Concurrent last-item orders: only reservations that fit `available` succeed
- Pending orders, including COD and pay-at-shop, expire after `reservationMinutes` (default 30)
- Confirmed, processing, ready, out-for-delivery, and partially fulfilled orders do not auto-expire
- Cancel or expiry releases remaining reserved quantity exactly once
- Fulfilment consumes reserved quantity and deducts `onHand`
- Partial fulfilment consumes only fulfilled quantity; remainder stays reserved while the order remains open, or is released if the remainder is cancelled

## Failed payment after order create

- Order stays `pending` and payment stays `failed` or `unpaid`
- Reservation follows the normal pending expiry unless staff confirm a pay-later or COD path
- Client redirect never marks payment successful

## Pricing and tax

- Server resolves price from branch override, else business default, else rejects the line
- Server computes discount, tax, delivery fee, and totals
- Client-supplied totals are ignored
- Tax is configurable; legal invoice format is not claimed

## Sale posting

- POS and online sales post revenue and COGS at fulfilment/handover
- Immediate POS handover posts at sale completion
- Partial fulfilment posts only fulfilled lines and quantities
- Unfulfilled reserved quantity is not revenue

## Costing — moving weighted average

On receipt of quantity `q` at cost `c`:

```text
newAvg = (onHand * avgCost + q * c) / (onHand + q)
```

Rules:

- Fulfilment, damage, loss, and supplier return use current average cost
- Customer restock return returns goods at the original fulfilment cost when known, else current average
- Transfer-out removes quantity at source average; transfer-in adds the same cost to the destination
- Positive adjustments require an explicit cost; default is current average
- Zero or negative resulting on-hand after a costed outbound movement sets average handling explicitly: if on-hand becomes zero, keep last average for the next receipt unless a later decision changes this
- Quantity precision follows the unit; money rounds to paisa with a documented half-up rule

## Wallet and receivables

- Wallet is a liability; credit sale is a receivable
- One customer can have both at the same business; statements show both
- Wallet spend cannot exceed available wallet
- Wallet is never shared across businesses

## Payments and refunds

- Payments link to business, and to sale/order/customer as applicable
- Partial payments are allowed
- Refunds reference original payments
- Mixed methods, including wallet plus cash, are allowed
- Gateway webhooks are verified and idempotent

## Purchasing

- Partial receipts increase stock only for received quantities
- Supplier payment reduces payable, not stock
- Supplier return reduces stock and payable

## Returns and damage

- Customer return disposition is `restock` or `damage`
- Restock increases `onHand`; damage does not return sellable stock
- Damage/loss adjustments require reason, actor, and financial impact

## Transfers

- Transfer-out and transfer-in are separate auditable movements
- In-transit quantity is not available at either branch
- Both sides must reconcile to the transfer document

## Suspension

- Suspended business: no operational writes, records retained

## Idempotency

Required for order submit, payment post, webhook processing, fulfilment, refund, and reservation expiry.
