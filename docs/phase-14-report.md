# Phase 14 — Expenses, cash, accounting, and reports

## What I accomplished

- Added a default chart of accounts for each business
- Posted balanced journals from purchases, sales, orders, payments, refunds, stock, expenses, and cash
- Added expense categories, expenses, and expense attachments
- Added branch cash sessions, cash-in/cash-out, and close variance
- Added trial balance, profit and loss, balance sheet, cash flow, receivables, payables, wallet liability, and inventory reports
- Added Swagger docs and automated tests

## Implementation details

- Journals are append-only. A correction is a reversing journal that references the original
- Debits must equal credits
- Reports read posted journals and existing customer, supplier, wallet, and stock snapshots
- Profit is not calculated as sales minus purchases
- Discounts use contra account `4100` because sales already store discount separately
- Inventory journals use business-level account `1200`. Branch stock stays in the stock ledger
- Tax credits `2200` when a sale or fulfilment includes tax. This is not a legal tax-compliance claim
- Cash session variance uses `5200` Cash over / short
- Opening stock credits owner equity
- A cash session is optional. If one is open, cash sales, cash expenses, and cash payments update that session
- Cashiers cannot read financial reports
- This is not presented as legally compliant accounting

## Database/API changes

Collections:

- `accounts`
- `journalentries`
- `expensecategories`
- `expenses`
- `cashsessions`
- `cashmovements`

Endpoints:

- `GET /api/v1/accounts`
- `GET/POST /api/v1/journals`
- `GET /api/v1/journals/:id`
- `POST /api/v1/journals/:id/reverse`
- `GET/POST /api/v1/expense-categories`
- `GET/POST /api/v1/expenses`
- `POST /api/v1/expenses/:id/attachments`
- `GET /api/v1/cash-sessions`
- `POST /api/v1/cash-sessions/open`
- `POST /api/v1/cash-sessions/:id/movements`
- `POST /api/v1/cash-sessions/:id/close`
- `GET /api/v1/reports/:reportKey`

## Testing performed

- `npm run typecheck` passed
- `npm test` — backend 47 tests and mobile 3 tests
- Live smoke: cash sale `18000` and expense `5000` produced a balanced trial balance, revenue `18000`, expenses `17000`, profit `1000`
- Swagger Accounting group is present with titles, descriptions, request examples, and Try it out

## Delivered

- Accounting, expense, cash, and report APIs
- Manual checks in [docs/manual-testing.md](manual-testing.md)

## Remaining / known issues

- Owner website accounting screens are Phase 15
- Staff mobile accounting screens are Phase 16
- Notifications are Phase 17
- Local tax and invoice review is still required before any legal compliance claim
- Journals start from Phase 14 posting. Older documents created before this phase are not backfilled

## Next recommended phase

Phase 15 — owner/staff web dashboard, operational screens, and reports.
