# Accounting posting matrix

Phase 14 implemented this matrix. It is not a claim of legal compliance. Account codes are the default chart.

Default accounts:

| Code | Name | Type |
|---|---|---|
| 1000 | Cash on hand | Asset |
| 1010 | Bank | Asset |
| 1100 | Accounts receivable | Asset |
| 1200 | Inventory | Asset |
| 2000 | Accounts payable | Liability |
| 2100 | Customer wallet / advances | Liability |
| 2200 | Tax payable | Liability |
| 3000 | Owner equity | Equity |
| 4000 | Sales revenue | Income |
| 4100 | Sales discounts | Contra income |
| 5000 | Cost of goods sold | Expense |
| 5100 | Inventory loss / damage | Expense |
| 5200 | Cash over / short | Expense |
| 6000 | Operating expenses | Expense |

Tax lines are omitted below when tax is disabled. When tax is enabled, fulfilment also credits tax payable for the tax portion.

## Purchase receipt

Goods received, not merely ordered.

- Debit 1200 Inventory
- Credit 2000 Accounts payable  
  or Credit 1000/1010 if paid immediately and the business treats it as cash purchase

## Purchase payment

- Debit 2000 Accounts payable
- Credit 1000 Cash or 1010 Bank

## Sale / fulfilment

Posted only for fulfilled quantity.

- Debit 1000/1010/1100 according to settlement
- Credit 4000 Sales revenue
- Debit 4100 if discount is tracked separately
- Debit 5000 COGS
- Credit 1200 Inventory at weighted-average cost

If the sale is unpaid, debit 1100 instead of cash/bank.

## Customer payment

- Debit 1000/1010
- Credit 1100 Accounts receivable

## Wallet top-up

- Debit 1000/1010
- Credit 2100 Customer wallet

## Wallet usage

- Debit 2100 Customer wallet
- Credit 1100 or Credit 4000 depending on whether the sale was already posted as receivable

Preferred rule: if fulfilment already posted receivable, wallet usage clears receivable. If wallet is taken at fulfilment for a paid sale, fulfilment debits wallet liability instead of cash.

## Customer refund

Cash/bank refund:

- Debit 4000 or a sales-returns account
- Credit 1000/1010
- If goods restock: Debit 1200, Credit 5000

Wallet refund:

- Credit 2100 instead of cash/bank

## Supplier return

- Debit 2000 Accounts payable
- Credit 1200 Inventory

## Expense

- Debit 6000 Operating expenses
- Credit 1000/1010

## Stock loss / damage

- Debit 5100 Inventory loss / damage
- Credit 1200 Inventory at average cost

## Branch transfer

Within one business, inventory stays an asset. No revenue.

- Destination branch inventory up, source branch inventory down, same cost
- If branch-level inventory sub-accounts exist, debit destination and credit source
- If inventory is business-level only, the journal may be omitted and stock movements carry the audit; Phase 14 will choose one approach and keep reports consistent

## Reversals

A reversal posts the opposite journal and references the original. Reports use net posted amounts.

## Phase 14 working decisions

- Sales discounts use contra account `4100`
- Inventory journals stay on business-level account `1200`; branch quantity stays in the stock ledger
- Enabled tax credits `2200`; legal invoice mapping still needs local review
- Cash session variance uses `5200` Cash over / short
- Opening stock credits `3000` Owner equity
