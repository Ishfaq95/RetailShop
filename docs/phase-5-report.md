# Phase 5 — Products, categories, variants, units, conversions, and pricing

## What I accomplished

- Added business-scoped categories, units, and unit conversions
- Added products with variants, SKU uniqueness, optional barcodes, cost, and low-stock thresholds
- Added default prices, branch price overrides, and price history
- Added product image upload through a local disk `ObjectStorage` adapter
- Added a public customer-visible catalogue that hides cost
- Added catalogue authorization and tenant isolation tests

## Implementation details

- Catalogue records always use the active business from the server session
- SKU is unique per business. Barcode is unique per business when present
- Unit conversions require the same dimension and a factor greater than zero
- Sale or purchase units that differ from the base unit need a conversion
- Money is stored as integer paisa. The server resolves branch override first, then the business default
- Price changes append history. Previous open history rows receive `effectiveTo`
- Cost is stored on the variant and written to cost history. Stock balances are still Phase 6
- Images accept JPEG, PNG, or WebP up to 2 MB and are served through API routes, not a public folder
- No cloud storage provider was selected

## Database/API changes

Collections:

- `categories`
- `units`
- `unitconversions`
- `products`
- `productvariants`
- `pricehistories`
- `branchpriceoverrides`
- `costhistories`
- `storedfiles`

Endpoints:

- `GET/POST /api/v1/categories`
- `PATCH /api/v1/categories/:id`
- `GET/POST /api/v1/units`
- `GET/POST /api/v1/units/conversions`
- `GET/POST /api/v1/products`
- `GET/PATCH /api/v1/products/:id`
- `POST /api/v1/products/:id/images`
- `GET /api/v1/files/:id`
- `GET/POST /api/v1/prices`
- `GET /api/v1/prices/resolve`
- `GET /api/v1/public/shops/:slug/products`
- `GET /api/v1/public/files/:id`

## Testing performed

- `npm run typecheck` passed
- `npm test` — 12 tests passed
- Live smoke test: created a shop, piece unit, category, and product, then confirmed the public catalogue hid cost

## Delivered

- Catalogue, pricing, and local image storage APIs
- Manual checks in [docs/manual-testing.md](manual-testing.md)

## Remaining / known issues

- No website or mobile catalogue screens yet
- Inventory quantities, reservations, and stock movements are Phase 6
- Cloud object storage waits for a provider decision
- Tax class is stored as a label only. Legal invoice format is not claimed

## Next recommended phase

Phase 6 — inventory ledger, balances, adjustments, counts, and reservations.
