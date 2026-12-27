# Phase 18 — Performance, accessibility, localization, and UX refinement

## What I accomplished

- Paginated the main list APIs with `page` and `limit` (default 20, max 100) and returned `meta.page`, `meta.limit`, `meta.total`, and `meta.sort`
- Added catalogue search on product name or SKU for staff and public shop lists
- Added website page controls, catalogue/POS search, skip link, focus styles, labeled navigation, offline banner, and a collapsible small-screen menu
- Added mobile accessibility labels, 44px touch targets, bottom safe areas, tablet max width, network error text, and load-more on orders and notifications
- Kept English as the only shipped language and made notification templates fall back to English
- Fixed barcode uniqueness so two products without a barcode can exist in the same shop

## Implementation details

List endpoints now follow the existing public-shop pagination convention. Clients that need a picker, such as POS and inventory, request `limit=100`. Website list screens use Previous/Next. Mobile order and notification screens use Load more.

Product search is a real API query (`q`) on name or SKU. The website catalogue and POS send that query. The customer app filters the loaded public catalogue by name or SKU after paging through the public product list.

English strings for the new website and mobile chrome live in `apps/web/src/lib/strings.ts` and `apps/mobile/src/strings.ts`. Notification rendering accepts a locale and falls back to English. No Urdu pack and no language switcher were added.

The barcode unique index is now partial: it applies only when barcode is a non-empty string. The previous sparse unique index treated missing barcodes as duplicates, so a shop could not keep two products without barcodes.

No new business modules, payment providers, push providers, or load-test tooling were added.

## Database/API changes

- `products` index `(businessId, name)`
- `productVariants` barcode unique index is partial on a present barcode
- Paginated: `GET /products`, `GET /public/shops/:slug/products`, `GET /orders`, `GET /customer/orders`, `GET /sales`, `GET /customers`, `GET /payments`, `GET /notifications`
- Search: `q` on staff and public product lists

## Testing performed

- `npm run typecheck` for backend, mobile, and website passed
- `npm test` — backend 55 tests, mobile 6 tests, website 2 tests
- Catalogue test: 21 products paginate, name search and SKU search work, invalid `limit=200` returns 400
- Live API: `GET /public/shops/phase-sixteen-shop/products?limit=5` returned Green Tea with `meta.total` 1
- Website: owner signed in, catalogue SKU search found Green Tea, unknown search showed empty, orders listed ORD-000004 to ORD-000001, order detail opened, notifications inbox loaded, POS search found Green Tea · TEA-16, skip link focused and moved to `#main`
- USB phone `89herkpjvg8lpbuo` was not attached, so mobile screens were not rechecked on device
- iOS runtime still needs a Mac

## Delivered

- Paginated lists, catalogue search, website and mobile accessibility/UX states, English localization seam, barcode uniqueness fix

## Remaining / known issues

- Other lists such as purchases, expenses, journals, audit, and inventory movements still use their earlier hard limits
- Urdu and a language switcher wait for an explicit language approval
- Live FCM/APNs, email, and SMS stay pending until providers are approved
- iOS runtime still needs a Mac
- Load, concurrency, backup/restore, and security review belong to Phase 19
- Local tax and invoice review is still required before any legal compliance claim

## Next recommended phase

Phase 19 — end-to-end QA, security review, load/concurrency, backup/restore. Do not start it until this phase is accepted.
