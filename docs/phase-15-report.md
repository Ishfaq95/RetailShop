# Phase 15 — Owner and staff website

## What I accomplished

- Added the owner/staff website in `apps/web`
- Connected every operational screen to the live API
- Hid navigation items the signed-in role cannot use
- Added dashboard counters, operational reports, and an audit list
- Documented the new endpoints in Swagger

## Implementation details

The website uses React, TypeScript, Vite, React Router, Redux Toolkit, TanStack Query, Axios, React Hook Form, Zod, and Recharts.

Dashboard numbers come from `GET /api/v1/dashboard`. A cashier sees sales and customer figures. An owner also sees posted revenue, expenses, and profit. Unfulfilled orders are not counted as sales.

Operational reports read completed POS sales, posted order fulfilment, purchases, stock, payments, refunds, expenses, and cash sessions. Each report says whether pending or unfulfilled records are included. Financial report responses stay in the Phase 14 shape.

The audit screen reads real audit rows. There is no fake log.

Invoice numbering and a configurable payment-method catalogue are not settings on the current API, so the settings screen does not invent them.

## Database/API changes

No new collections.

Endpoints:

- `GET /api/v1/access`
- `GET /api/v1/dashboard`
- `GET /api/v1/audit`
- `GET /api/v1/reports/:reportKey` now also accepts operational report keys and date, branch, product, category, customer, supplier, and payment-method filters

## Testing performed

- `npm run typecheck` for the backend and website passed
- `npm test` — backend 49 tests, mobile 3 tests, website 2 tests
- Website served at `http://localhost:5173`
- Browser check: register, create shop, add a product, post opening stock, complete POS sale `POS-000001` for PKR 50.00. Dashboard showed 1 sale, posted revenue PKR 50.00, COGS PKR 30.00, profit PKR 20.00. `sales-summary` and `profit-loss` matched. Audit listed real actions. A cashier saw a reduced menu, and `/audit` showed permission denied
- Android customer app launched on physical phone `89herkpjvg8lpbuo` (Redmi 22120RN86G). Home screen opened for signed-in user Test. Shop `phase-fifteen-shop` loaded from the API and showed Mineral Water at PKR 50.00, In stock

## Delivered

- Owner/staff website
- Manual checks in [docs/manual-testing.md](manual-testing.md)

## Remaining / known issues

- Staff mobile workflows are Phase 16
- Notifications are Phase 17
- Android emulator still exits during or after app launch. The customer app was confirmed on the attached USB phone instead
- iOS runtime still needs a Mac
- Local tax and invoice review is still required before any legal compliance claim
- Journals start from Phase 14 posting. Older documents are not backfilled

## Next recommended phase

Phase 16 — owner/staff mobile workflows.
