# Ledger strategy

Financial and inventory truth lives in append-only ledgers. Snapshots exist for performance and must be reconcilable to those ledgers.

## Stock movement ledger

Each movement records:

- `businessId`, `branchId`, `variantId`
- `type`: `opening` | `purchase_receipt` | `sale_fulfilment` | `customer_return` | `supplier_return` | `damage` | `loss` | `adjustment` | `transfer_out` | `transfer_in` | `reservation_hold` | `reservation_release` | `reversal`
- `quantity` in base unit, signed by direction policy documented in code
- `unitId` and original quantity if entered in another unit
- `onHandBefore`, `onHandAfter`, `reservedBefore`, `reservedAfter`
- `unitCostMinor`, `totalCostMinor` when relevant
- `sourceType`, `sourceId`
- `actorId`, `reason`, `createdAt`

Balances:

- `available = onHand - reserved`
- Default policy rejects any update that would make `available < 0` or `onHand < 0`

Reservation hold/release change `reserved` and `available`. They do not change `onHand`. Fulfilment decreases `onHand` and `reserved` together.

## Customer receivable ledger

`customerLedger` entries:

- `invoice` / fulfilment charge
- `payment`
- `credit_note` / return
- `adjustment`
- `reversal`

Positive balance means the customer owes the business.

## Wallet ledger

`walletLedger` entries:

- `top_up`
- `spend`
- `refund_in`
- `adjustment`
- `reversal`

Positive balance means the business holds customer funds. Spend cannot exceed available wallet balance.

Wallet and receivable are never posted as one net customer balance.

## Supplier ledger

- Opening balance
- Purchase receipt / invoice
- Payment
- Return / debit note
- Adjustment
- Reversal

## Journal ledger

Every posted financial event creates a balanced journal. Source documents remain. Reversals create a new journal that references the original.

## Snapshot collections

- `stockBalances`
- Customer profile receivable and wallet snapshots
- Supplier outstanding snapshot

Snapshots update in the same transaction as the ledger write. A reconciliation job or report can rebuild them from the ledger.

## Immutability rules

- No updates to posted ledger amounts
- No deletes of posted documents
- Corrections are new rows
- Reports exclude reversed originals or include both original and reversal so the net is correct; they must not count the original twice
