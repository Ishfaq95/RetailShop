# Manual testing guide

Use this after automated tests. It explains what each finished phase actually delivered, what is still pending, and how to check the work yourself.

Update this file at the end of every later phase.

## Current status

| Phase | Name | Status |
|---|---|---|
| 0 | Audit, risks, roadmap | Done — documents only |
| 1 | Architecture and design | Done — documents only |
| 2 | Backend foundation and login | Done — API only |
| 3 | Business onboarding and branches | Done — API only |
| 4 | Roles and staff permissions | Done — API only |
| 5 | Products, units, prices | Done — API only |
| 6 | Inventory and reservations | Done — API only |
| 7 | Suppliers and purchasing | Done — API only |
| 8 | Customers, wallet, credit | Done — API only |
| 9 | POS sales | Done — API only |
| 10 | Customer mobile app, Android and iOS | Done — shop directory after login; QR and deep links still open a shop; Android confirmed on USB phone `89herkpjvg8lpbuo`; iOS still needs a Mac |
| 11 | Order management and partial fulfilment | Done — API only |
| 12 | Pickup and delivery | Done — API only |
| 13 | Payments and refunds | Done — API only |
| 14 | Accounting and financial reports | Done — API only |
| 15 | Owner/staff website | Done — real API screens |
| 16 | Owner/staff mobile | Done — permission-based staff tabs on the same Android/iOS app |
| 17 | Live notifications | Done — Socket.IO, in-app inbox, sandbox push; live FCM/APNs still pending provider approval |
| 18 | Performance, accessibility, localization, UX | Done — paginated lists, catalogue search, skip link, offline banner, mobile labels and safe areas; English only |
| 19 | E2E QA, security, load/concurrency, backup/restore | Done — scenario tests, security fixes, local load check, backup/restore scripts, Playwright website flow |
| 20 | Production deployment, monitoring, CI/CD, runbooks | Done — production guards, health metrics, Docker/CI files, runbooks. No host selected; Docker not built here; no IPA |
| 21 | JazzCash and Easypaisa shop collections | Done in code — hosted checkout and mobile WebView; live payment still needs merchant credentials |

The owner website is at `http://localhost:5173` after `npm run dev:web`. Phases 2–9 can still be tested from Swagger. Phase 10 adds the customer mobile app. Android runtime needs JDK and the Android SDK. iOS runtime needs a Mac.

## How to start the system for manual testing

Open two terminals in `e:\ishfaq\RetailShopManagement`.

Terminal 1:

```bash
npm run mongo:local
```

Wait until it says the replica set is ready.

Terminal 2:

```bash
npm run build --workspace=@retail/shared
npm run dev:backend
```

Then open:

- API docs: http://localhost:4000/api/docs
- Health: http://localhost:4000/health

### How to test APIs in Swagger

1. Open http://localhost:4000/api/docs
2. Open **Auth → Login** or **Register**, click **Try it out**, then **Execute**
3. Copy `data.tokens.accessToken`
4. Click **Authorize**, paste the token, click **Authorize**
5. Create a shop with **Businesses → Create a business** if needed
6. Open any other endpoint, click **Try it out**, fill the example, and **Execute**

Every implemented API is listed there with a title, description, and sample request. Later phases must add their new APIs to the same page.

---

## Phase 0 — Planning and repository check

### What was done

- Read the full requirements file
- Confirmed the project started empty
- Recorded risks, assumptions, and the phase plan
- Confirmed Pakistan/PKR, COD reservation timing, and fulfilment posting rules

### What is pending

- Nothing from Phase 0 itself. Later phases implement the plan.

### Manual checks

1. Open `Retail_Shop_Management_SaaS_Requirements.md` and confirm it is still the master requirements file.
2. Open `docs/phase-0-report.md` and `docs/architecture/roadmap.md`.
3. Confirm the roadmap still lists Phases 0–21.
4. Confirm iOS is documented in `docs/architecture/ios-handoff.md`.

You should see planning documents, not a working shop system.

---

## Phase 1 — Architecture and design

### What was done

Design documents for:

- Tenant and branch isolation
- Database collections and indexes
- Stock, wallet, payment, and accounting rules
- API shape
- Screen list
- Later notifications
- iOS/Mac handoff

### What is pending

- These designs are not fully built yet. Only login/auth from Phase 2 exists in code.

### Manual checks

1. Open `docs/architecture/overview.md` and confirm the three apps: web, mobile, backend.
2. Open `docs/database/schema.md` and confirm collections such as users, businesses, stock, sales, wallets.
3. Open `docs/decisions/business-rules.md` and confirm:
   - available stock = on-hand minus reserved
   - wallet and unpaid credit stay separate
   - sale revenue posts at fulfilment
4. Open `docs/architecture/screens.md` and confirm website/mobile screens are listed for later phases.

You should **not** find product, stock, POS, or order screens yet.

---

## Phase 2 — Backend foundation and authentication

### What was done

- Created the backend API
- Connected it to MongoDB
- Added register, login, refresh, logout, password reset, and current-user
- Added validation, error format, logging, and API docs
- Automated tests passed

### What is pending

- No business/shop creation
- No staff roles
- No products, stock, sales, or orders
- No website or mobile screens
- Password reset sends a Gmail OTP and does not return the OTP in the API response
- `/auth/me` returns `memberships: []` because shops are not built yet

### Manual checks

Use http://localhost:4000/api/docs or Postman. Send JSON.

#### 1. Health

- Open http://localhost:4000/health  
  Expect: `"status": "ok"`
- Open http://localhost:4000/health/ready  
  Expect: `"status": "ready"`

If ready fails, MongoDB is not running. Start `npm run mongo:local`.

#### 2. Register

`POST http://localhost:4000/api/v1/auth/register`

```json
{
  "name": "Manual Tester",
  "email": "manual.tester@example.com",
  "password": "Password123"
}
```

Expect:

- HTTP 201
- `data.user.email` is `manual.tester@example.com`
- `data.tokens.accessToken` and `data.tokens.refreshToken` are present
- password is **not** returned

Copy both tokens.

#### 3. Duplicate register

Send the same register body again.

Expect: HTTP 409, account already exists.

#### 4. Weak password / missing email and phone

```json
{
  "name": "A",
  "password": "short"
}
```

Expect: HTTP 400 validation error.

#### 5. Login

`POST http://localhost:4000/api/v1/auth/login`

```json
{
  "email": "manual.tester@example.com",
  "password": "Password123"
}
```

Expect: HTTP 200 and new tokens.

Wrong password should return HTTP 401.

#### 6. Current user

`GET http://localhost:4000/api/v1/auth/me`

Header:

```text
Authorization: Bearer <accessToken>
```

Expect: HTTP 200 and your user.

Call the same URL with **no** token. Expect: HTTP 401.

#### 7. Refresh token

`POST http://localhost:4000/api/v1/auth/refresh`

```json
{
  "refreshToken": "<refreshToken>"
}
```

Expect: HTTP 200 and a **new** refresh token.

Send the **old** refresh token again. Expect: HTTP 401. This proves rotation.

#### 8. Logout

`POST http://localhost:4000/api/v1/auth/logout`

Header: `Authorization: Bearer <accessToken>`

```json
{
  "refreshToken": "<latestRefreshToken>"
}
```

Expect: HTTP 200.

Then call `/auth/me` with the old access token. Expect: HTTP 401.

#### 9. Password reset

`POST http://localhost:4000/api/v1/auth/password/forgot`

```json
{
  "email": "manual.tester@example.com"
}
```

Expect: HTTP 200. The OTP is emailed to Gmail and is not returned in the response.

`POST http://localhost:4000/api/v1/auth/password/reset`

```json
{
  "email": "manual.tester@example.com",
  "otp": "<otp-from-gmail>",
  "password": "NewPassword123"
}
```

Expect: HTTP 200.

Old password login should fail. New password login should work.

#### 10. Phone login

Register with phone instead of email:

```json
{
  "name": "Phone User",
  "phone": "+923001234567",
  "password": "Password123"
}
```

Login with the same phone and password. Expect success.

### Phase 2 pass rule

Phase 2 is manually accepted if health, register, login, me, refresh, logout, and password reset all behave as above, and there is still no shop/POS/mobile UI.

After Phase 3, `/auth/me` still works. If that user has created a shop, `memberships` will no longer be empty.

---

## Phase 3 — Create a shop, branch, and public shop URL

### What was done

- A logged-in user can create a business
- The system also creates the owner membership and first branch
- Each business gets a unique slug, for example `ali-mart`
- Public shop lookup works by slug
- One owner cannot edit another shop’s branch
- Platform admin can suspend a shop; records stay, new writes stop

### What is pending

- Staff invites and custom roles
- Products, stock, POS, orders
- Website and mobile screens
- QR image generation; the shop path is ready

### Manual checks

Login first and copy `accessToken`.

#### 1. Create a business

`POST http://localhost:4000/api/v1/businesses`

Header: `Authorization: Bearer <accessToken>`

```json
{
  "name": "Manual Mart",
  "slug": "manual-mart"
}
```

Expect:

- HTTP 201
- business slug `manual-mart`
- first branch code `MAIN`
- owner membership `active`

#### 2. Current user now has a membership

`GET http://localhost:4000/api/v1/auth/me`

Expect: `memberships` contains the new shop.

#### 3. Current business

`GET http://localhost:4000/api/v1/businesses/current`

Expect: `manual-mart`, currency `PKR`.

#### 4. Public shop URL

Open http://localhost:4000/api/v1/public/shops/manual-mart

Expect: shop name and `shopPath` `/shop/manual-mart`. No login needed.

#### 5. Branches

`GET http://localhost:4000/api/v1/branches`  
Expect: one branch.

`POST http://localhost:4000/api/v1/branches`

```json
{
  "name": "Second Branch",
  "code": "BR2"
}
```

Expect: HTTP 201.

#### 6. Isolation

Register a second user, create `other-mart`, then try to edit the first shop’s branch id with the second user’s token.

Expect: HTTP 404. The second user must not change the first shop.

#### 7. Suspend

This needs a platform admin. Either:

- set `PLATFORM_ADMIN_EMAIL` and `PLATFORM_ADMIN_PASSWORD` in `apps/backend/.env` and restart the API, then login as that admin, or
- ask for a local admin user to be created

Then:

`POST http://localhost:4000/api/v1/platform/businesses/<businessId>/suspend`

Owner can still read the business, but creating another branch should fail with `BUSINESS_SUSPENDED`.

A normal owner calling `/platform/businesses` should get HTTP 403.

### Phase 3 pass rule

Phase 3 is manually accepted if a user can create a shop, see the public slug, add a branch, and cannot edit another shop’s branch.

---

## Phase 4 — Roles and staff

### What was done

- A new shop now has 6 default roles: Owner, Manager, Cashier, Inventory, Accountant, Delivery
- Owner can create a custom role
- Owner can invite staff by email or phone
- Staff accept the invite and then login
- Cashier cannot create branches or view the staff list
- A staff member limited to one branch cannot update another branch
- A role from another shop cannot be assigned

### What is pending

- Email/SMS invite delivery
- Website and mobile staff screens
- Products, stock, POS, and orders

### Manual checks

Login as an owner who already created a shop.

#### 1. List roles

`GET http://localhost:4000/api/v1/roles`

Header: `Authorization: Bearer <ownerAccessToken>`

Expect 6 roles, including Cashier.

#### 2. Invite a cashier

`POST http://localhost:4000/api/v1/staff`

```json
{
  "name": "Cashier Manual",
  "email": "cashier.manual@example.com",
  "roleIds": ["<cashierRoleId>"]
}
```

Expect HTTP 201 and `inviteToken` in development. No email is sent.

#### 3. Accept the invite

`POST http://localhost:4000/api/v1/staff/accept`

```json
{
  "token": "<inviteToken>",
  "password": "Password123"
}
```

Expect HTTP 200.

#### 4. Cashier login and denial

Login as `cashier.manual@example.com`.

`POST /api/v1/branches` with that token should return HTTP 403.

`GET /api/v1/staff` with that token should return HTTP 403.

#### 5. Branch limit

Create a second branch as owner. Invite a manager with `branchIds` set to only the first branch. Accept the invite.

The manager can update the first branch. Updating the second branch should return `BRANCH_FORBIDDEN`.

### Phase 4 pass rule

Phase 4 is manually accepted if the owner can invite staff, the cashier is blocked from branch management, and a branch-limited staff member cannot edit another branch.

---

## Phase 5 — Products, units, and prices

### What was done

- Categories, units, and unit conversions
- Products with variants, SKU, barcode, cost, and low-stock threshold
- Default prices, branch price overrides, and price history
- Product image upload to local disk
- Public shop catalogue that hides cost
- Cashier can read products but cannot create them

### What is pending

- Stock on-hand, reserved, and available quantities
- Purchasing, POS, website, and mobile catalogue screens
- Cloud image storage

### Manual checks

Use the owner token from earlier phases, or register and onboard a new shop.

#### 1. Create a unit and category

`POST http://localhost:4000/api/v1/units`

```json
{
  "name": "Piece",
  "code": "PCS",
  "dimension": "count",
  "precision": 0
}
```

`POST http://localhost:4000/api/v1/categories`

```json
{
  "name": "Grocery"
}
```

Expect HTTP 201 for both. Copy the unit id and category id.

#### 2. Create a product

`POST http://localhost:4000/api/v1/products`

```json
{
  "name": "Tea Pack",
  "categoryId": "<categoryId>",
  "baseUnitId": "<unitId>",
  "variants": [
    {
      "sku": "TEA-1",
      "defaultPriceMinor": 18000,
      "costMinor": 12000
    }
  ]
}
```

Expect HTTP 201. `18000` means PKR 180.00. Copy the product id and variant id.

Creating the same SKU again should return HTTP 409.

#### 3. Reject a bad conversion

Create a kilogram unit with dimension `weight`. Then:

`POST http://localhost:4000/api/v1/units/conversions`

```json
{
  "fromUnitId": "<kgUnitId>",
  "toUnitId": "<pieceUnitId>",
  "factor": "1000"
}
```

Expect HTTP 400 because piece and kilogram are different dimensions.

#### 4. Set a branch price

`POST http://localhost:4000/api/v1/prices`

```json
{
  "variantId": "<variantId>",
  "branchId": "<branchId>",
  "priceMinor": 17000
}
```

Then `GET /api/v1/prices/resolve?variantId=<variantId>&branchId=<branchId>`.

Expect `priceMinor` 17000 and `source` `branch`.

`GET /api/v1/prices?variantId=<variantId>` should show price history.

#### 5. Upload a product image

In Postman, `POST /api/v1/products/<productId>/images` with form-data field `image` as a JPEG or PNG file.

Expect HTTP 201 and a `url`. Opening that URL with the owner token should return the image.

#### 6. Public catalogue hides cost

`GET http://localhost:4000/api/v1/public/shops/<your-shop-slug>/products`

Expect the product to appear without `costMinor`.

#### 7. Cashier cannot create products

Login as the cashier from Phase 4.

`GET /api/v1/products` should work.

`POST /api/v1/products` should return HTTP 403.

### Phase 5 pass rule

Phase 5 is manually accepted if the owner can create a product with a price, a bad unit conversion is rejected, the public catalogue hides cost, and a cashier cannot create products.

---

## Phase 6 — Inventory and reservations

### What was done

- Stock balances for on-hand, reserved, and available
- Append-only stock movement ledger
- Opening stock, adjustments, damage, and loss
- Stock counts that post variance instead of overwriting balances
- Branch transfers
- Reservations that hold available stock without reducing on-hand
- Release, consume, and expiry of reservations
- Public catalogue now shows stock according to shop visibility
- Cashier cannot change stock

### What is pending

- Purchasing and goods receipt
- POS sales and online orders
- Website and mobile inventory screens
- Accounting journals for stock value

### Manual checks

Use the owner token from earlier phases, or register and onboard a new shop. Create a piece unit and a product first if needed. Copy `branchId` and `variantId`.

#### 1. Opening stock

`POST http://localhost:4000/api/v1/inventory/adjustments`

```json
{
  "branchId": "<branchId>",
  "variantId": "<variantId>",
  "quantity": "5",
  "direction": "increase",
  "type": "opening",
  "unitCostMinor": 12000
}
```

Expect HTTP 201, `onHand` `5`, `available` `5`.

`GET /api/v1/inventory/balances?branchId=<branchId>` should show the same quantities.

`GET /api/v1/inventory/movements` should show an `opening` movement.

#### 2. Decrease without a reason

```json
{
  "branchId": "<branchId>",
  "variantId": "<variantId>",
  "quantity": "1",
  "direction": "decrease",
  "type": "damage"
}
```

Expect HTTP 400.

#### 3. Damage

```json
{
  "branchId": "<branchId>",
  "variantId": "<variantId>",
  "quantity": "1",
  "direction": "decrease",
  "type": "damage",
  "reason": "Broken pack"
}
```

Expect HTTP 201 and `onHand` `4`.

Trying to decrease more than available stock should return HTTP 409 `INSUFFICIENT_STOCK`.

#### 4. Reserve stock

`POST /api/v1/inventory/reservations`

```json
{
  "branchId": "<branchId>",
  "variantId": "<variantId>",
  "quantity": "1",
  "idempotencyKey": "manual-hold-001"
}
```

Expect HTTP 201. Then `GET /api/v1/inventory/balances?branchId=<branchId>` should show `onHand` unchanged, `reserved` `1`, and `available` reduced by 1.

Send the same body and idempotency key again. Expect the same reservation, not a second hold.

#### 5. Release once

`POST /api/v1/inventory/reservations/<reservationId>/release`

Expect HTTP 200 and status `released`. Available stock should go back up.

Call release again. Expect HTTP 409.

#### 6. Count variance

`POST /api/v1/inventory/counts`

```json
{
  "branchId": "<branchId>",
  "lines": [{ "variantId": "<variantId>", "countedQuantity": "3" }]
}
```

Expect HTTP 201 and a variance. Balances should match the counted quantity. The ledger should show an adjustment, not a silent overwrite.

#### 7. Transfer between branches

Create a second branch if needed.

`POST /api/v1/inventory/transfers`

```json
{
  "fromBranchId": "<branchId>",
  "toBranchId": "<secondBranchId>",
  "lines": [{ "variantId": "<variantId>", "quantity": "1" }]
}
```

Expect HTTP 201. Source on-hand should drop by 1. Destination on-hand should become 1. Destination average cost should match the source cost.

#### 8. Public stock hides cost

`GET http://localhost:4000/api/v1/public/shops/<your-shop-slug>/products`

Expect each variant to include `stock`. Cost must still be hidden. With the default visibility, stock looks like `{ "visibility": "availability", "status": "available" }`.

#### 9. Cashier cannot adjust stock

Login as the cashier from Phase 4.

`POST /api/v1/inventory/adjustments` should return HTTP 403.

### Phase 6 pass rule

Phase 6 is manually accepted if opening stock appears in balances, a reservation reduces available stock without reducing on-hand, release restores stock once, a transfer reconciles both branches, and a cashier cannot change stock.

---

## Phase 7 — Suppliers and purchasing

### What was done

- Supplier profiles and opening balances
- Purchase orders that do not change stock
- Partial and full goods receipts that increase stock and the supplier balance
- Direct purchases with `receiveNow`
- Supplier payments that reduce the payable and do not change stock
- Supplier returns that reduce stock and the payable
- Supplier statements
- Purchase invoice attachments
- Cashier cannot create purchases. Inventory staff can receive goods but cannot pay suppliers

### What is pending

- Customers, wallet, and credit
- POS sales and online orders
- Website and mobile purchasing screens
- Accounting journals for purchases

### Manual checks

Use the owner token from earlier phases, or register and onboard a new shop. Create a piece unit and a product first if needed. Copy `branchId`, `unitId`, and `variantId`.

#### 1. Create a supplier

`POST http://localhost:4000/api/v1/suppliers`

```json
{
  "name": "Tea Supplier",
  "phone": "03001234567",
  "openingBalanceMinor": 1000
}
```

Expect HTTP 201 and `balanceMinor` `1000`. `1000` means PKR 10.00. Positive balance means the shop owes the supplier.

`GET /api/v1/suppliers/<supplierId>/statement` should show an `opening` entry.

#### 2. Create a purchase order

`POST /api/v1/purchases`

```json
{
  "supplierId": "<supplierId>",
  "branchId": "<branchId>",
  "invoiceNumber": "INV-7",
  "invoiceDate": "2026-12-21",
  "lines": [
    {
      "variantId": "<variantId>",
      "quantity": "10",
      "unitId": "<unitId>",
      "unitCostMinor": 1000,
      "discountMinor": 0,
      "taxRateBps": 0
    }
  ]
}
```

Expect HTTP 201 and status `open`. `totalMinor` should be `10000`.

`GET /api/v1/inventory/balances?branchId=<branchId>` should still have no stock for this product.

`GET /api/v1/suppliers/<supplierId>` should still show `balanceMinor` `1000`.

#### 3. Receive part of the order

`POST /api/v1/purchases/<purchaseId>/receipts`

```json
{
  "lines": [{ "variantId": "<variantId>", "quantity": "4" }]
}
```

Expect HTTP 201 and status `partial`.

Stock on-hand should become `4`. Supplier balance should become `5000`.

Receiving `7` more should return HTTP 409, because only `6` remain.

#### 4. Receive the rest

Receive quantity `6`.

Expect status `received`. Stock on-hand should become `10`. Supplier balance should become `11000`.

#### 5. Pay part of the balance

`POST /api/v1/supplier-payments`

```json
{
  "supplierId": "<supplierId>",
  "amountMinor": 4000,
  "method": "cash",
  "purchaseId": "<purchaseId>"
}
```

Expect HTTP 201. Supplier balance should become `7000`. Stock should stay `10`.

Paying more than the remaining balance should return HTTP 409.

#### 6. Return goods

`POST /api/v1/supplier-returns`

```json
{
  "supplierId": "<supplierId>",
  "branchId": "<branchId>",
  "purchaseId": "<purchaseId>",
  "reason": "Damaged pack",
  "lines": [{ "variantId": "<variantId>", "quantity": "1", "unitId": "<unitId>" }]
}
```

Expect HTTP 201. Stock should drop by `1`. The supplier balance should drop by the returned value.

#### 7. Direct purchase

Create another purchase with `"receiveNow": true`.

Expect status `received` immediately, and stock should increase without a separate receipt call.

#### 8. Cashier cannot create a purchase

Login as the cashier from Phase 4.

`POST /api/v1/purchases` should return HTTP 403.

### Phase 7 pass rule

Phase 7 is manually accepted if a purchase order does not change stock, a partial receipt increases stock only for the received quantity, payment reduces the supplier balance without changing stock, and a cashier cannot create a purchase.

---

## Phase 8 — Customers, wallet, and credit

### What was done

- Business-specific customer profiles
- Optional link to a global login
- Separate receivable and wallet balances
- Opening receivable, charges, payments, and adjustments
- Wallet top-up, spend, and adjustments
- Separate receivable and wallet statements
- The same person can have a different wallet in each shop
- Cashier can list customers, add a customer, record a receivable payment, and top up a wallet

### What is pending

- POS sales that charge credit or spend wallet
- Mixed payments on one sale
- Refund to wallet
- Customer order and sales history
- Website and mobile customer screens
- Accounting journals for receivables and wallet liability

### Manual checks

Use the owner token from earlier phases, or register and onboard a new shop.

#### 1. Create a customer with opening credit

`POST http://localhost:4000/api/v1/customers`

```json
{
  "name": "Ali Customer",
  "phone": "03001112233",
  "openingReceivableMinor": 5000
}
```

Expect HTTP 201, `receivableMinor` `5000`, and `walletMinor` `0`. `5000` means PKR 50.00. There must be no combined net balance.

`GET /api/v1/customers/<customerId>/statement` should show an `opening` entry.

#### 2. Top up the wallet

`POST /api/v1/wallets/topups`

```json
{
  "customerId": "<customerId>",
  "amountMinor": 3000,
  "method": "cash"
}
```

Expect HTTP 201. Wallet should become `3000`. Receivable should stay `5000`.

#### 3. Pay part of the credit

`POST /api/v1/customers/<customerId>/payments`

```json
{
  "amountMinor": 2000,
  "method": "cash"
}
```

Expect HTTP 201. Receivable should become `3000`. Wallet should stay `3000`.

Paying more than the remaining receivable should return HTTP 409.

#### 4. Spend from the wallet

`POST /api/v1/wallets/spends`

```json
{
  "customerId": "<customerId>",
  "amountMinor": 1000
}
```

Expect HTTP 201. Wallet should become `2000`. Receivable should stay `3000`.

Spending more than the wallet should return HTTP 409.

#### 5. Statements stay separate

`GET /api/v1/customers/<customerId>/statement` should show receivable entries only, such as `opening` and `payment`.

`GET /api/v1/customers/<customerId>/wallet` should show wallet entries only, such as `top_up` and `spend`.

#### 6. Same person, two shops

Register a second owner and create another shop. Create a customer in each shop linked to the same `userId` if you have a third login.

Top up the wallet in the first shop. The second shop wallet for that person must stay `0`.

Reading the first shop customer with the second owner token should return HTTP 404.

#### 7. Cashier limits

Login as the cashier from Phase 4.

`GET /api/v1/customers` should work.

`POST /api/v1/customers` should work.

`POST /api/v1/customers/<customerId>/payments` should work.

`POST /api/v1/wallets/topups` should work.

`POST /api/v1/wallets/adjustments` should return HTTP 403.

### Phase 8 pass rule

Phase 8 is manually accepted if wallet and unpaid credit stay separate, overspend and overpay are rejected, one shop cannot read another shop’s customer, a cashier can add a customer and top up a wallet, and a cashier cannot adjust a wallet.

---

## Phase 9 — POS sales

### What was done

- Immediate POS sales with server-calculated prices and totals
- Mixed payments, including wallet plus cash
- Credit and partial payment when a customer is selected
- Receipt number and receipt data
- Returns with restock or damage
- Cancel of a sale that has no returns
- Cashier can sell. Inventory staff cannot sell. Cashier cannot return or cancel

### What is pending

- Website and mobile POS screens
- Online orders
- Gateway payments
- Accounting journals for sales
- Printed legal invoice format

### Manual checks

Use the owner token from earlier phases, or register and onboard a new shop. Create a piece unit and a product, then add opening stock. Copy `branchId`, `unitId`, and `variantId`.

#### 1. Cash sale

`POST http://localhost:4000/api/v1/pos/sales`

```json
{
  "branchId": "<branchId>",
  "lines": [{ "variantId": "<variantId>", "quantity": "2", "unitId": "<unitId>" }],
  "payments": [{ "method": "cash", "amountMinor": 36000 }]
}
```

If the product price is `18000`, expect HTTP 201, `totalMinor` `36000`, `paymentStatus` `paid`, and a receipt number such as `POS-000001`.

Sending a client `totalMinor` should return HTTP 400.

`GET /api/v1/inventory/balances?branchId=<branchId>` should show stock reduced by `2`.

`GET /api/v1/sales/<saleId>` should include `receipt` data for reprint.

#### 2. Walk-in credit is rejected

```json
{
  "branchId": "<branchId>",
  "lines": [{ "variantId": "<variantId>", "quantity": "1" }],
  "payments": []
}
```

Expect HTTP 400. A customer is required for unpaid credit.

#### 3. Mixed wallet and cash, then later credit payment

Create a customer and top up the wallet with `10000`.

```json
{
  "branchId": "<branchId>",
  "customerId": "<customerId>",
  "lines": [{ "variantId": "<variantId>", "quantity": "2" }],
  "payments": [
    { "method": "wallet", "amountMinor": 10000 },
    { "method": "cash", "amountMinor": 16000 }
  ]
}
```

If the sale total is `36000`, expect `creditMinor` `10000`. Wallet should become `0`. Receivable should become `10000`.

`POST /api/v1/customers/<customerId>/payments` with `10000` should clear the receivable and leave the wallet at `0`.

#### 4. Not enough stock

Try to sell more than available stock. Expect HTTP 409. No sale should be created.

#### 5. Return and damage

On a paid sale, return quantity `1` with `"disposition": "restock"` and a cash refund for the returned line amount. Stock should go back up.

Return another quantity with `"disposition": "damage"`. Stock should stay the same.

#### 6. Cancel

Create a new paid sale, then:

`POST /api/v1/sales/<saleId>/cancel`

```json
{
  "reason": "Entered by mistake"
}
```

Expect status `cancelled` and stock restored.

#### 7. Cashier and inventory limits

Login as the cashier from Phase 4. `POST /api/v1/pos/sales` should work.

`POST /api/v1/sales/<saleId>/returns` as cashier should return HTTP 403.

Login as inventory staff. `POST /api/v1/pos/sales` should return HTTP 403.

### Phase 9 pass rule

Phase 9 is manually accepted if the server prices the sale, stock drops on handover, wallet and credit stay separate, a walk-in credit sale is rejected, a restock return restores stock, and a cashier can sell but cannot return.

---

## Phase 10 — Customer mobile catalogue, cart, and checkout

### What was done

- Customer cart, checkout, history, tracking, and shop account APIs
- Pending COD / pay-at-shop orders that reserve stock without reducing on-hand quantity
- React Native customer app for Android and iOS
- After login, a searchable list of active shops
- Shop open by tapping a shop, scanning a QR, or `retailshop://shop/<slug>`
- Catalogue, cart, pickup or delivery checkout, confirmation, and tracking screens
- Shop account shows wallet and receivable separately

### What is pending

- Staff accept, reject, and fulfil orders
- Pickup and delivery operations
- Wallet or gateway payment at customer checkout
- Owner website
- Staff mobile screens
- Android launch on this PC until JDK and Android SDK are installed
- iOS launch and IPA until a Mac runs `pod install`

### How to test

Keep MongoDB and the backend running. Open http://localhost:4000/api/docs and confirm the **Customer orders** group.

#### 1. Prepare a shop

1. Register an owner and create a shop
2. Create a unit, a visible product with price `18000`, and opening stock `2`
3. Note the shop slug, business id, branch id, and variant id

#### 2. Public catalogue

Without a token:

- `GET /api/v1/public/shops` should list active shops with `id`, `name`, `slug`, `currency`, and branch names. It must not include owner, staff, cost, or ledger fields
- `GET /api/v1/public/shops?q=<part-of-name>` should return matching shops only
- A suspended shop must disappear from that list
- `GET /api/v1/public/shops/<slug>` should include `id`, `branches`, and `taxRateBps`
- `GET /api/v1/public/shops/<slug>/categories` should list active categories
- `GET /api/v1/public/shops/<slug>/products` should hide cost and show stock according to the shop visibility setting

#### 3. Cart and checkout

Register a customer, authorize with that token, then:

`PUT /api/v1/customer/carts/<businessId>`

```json
{
  "branchId": "<branchId>",
  "lines": [{ "variantId": "<variantId>", "quantity": "1" }]
}
```

Then:

`POST /api/v1/customer/orders`

```json
{
  "slug": "<slug>",
  "branchId": "<branchId>",
  "fulfilmentType": "pickup",
  "paymentIntent": "cod"
}
```

Expect HTTP 201, status `pending`, payment `unpaid`, and total `18000`. Owner stock should stay on-hand `2`, reserved `1`, available `1`.

`GET /api/v1/customer/orders` and `GET /api/v1/customer/orders/<orderId>` should show only that customer's order.

`GET /api/v1/customer/businesses/<businessId>/account` should show receivable and wallet as separate numbers.

#### 4. Last item

Have a second customer order quantity `1`, then a third customer order quantity `1`. The last request should return HTTP 409 and create no order.

#### 5. Customer app

1. For USB debugging, keep `apps/mobile/src/config.ts` at `http://127.0.0.1:4000`, then run `adb reverse tcp:4000 tcp:4000` and `adb reverse tcp:8081 tcp:8081`
2. From the repo root: `npm start --workspace=@retail/mobile`
3. Android, only after JDK and SDK exist: `npm run android --workspace=@retail/mobile`. If a phone is attached, pass its serial, for example `adb -s 89herkpjvg8lpbuo`
4. iOS, only on a Mac after `cd apps/mobile/ios && pod install`: `npm run ios --workspace=@retail/mobile`
5. Register or sign in as a customer
6. Confirm the home screen lists active shops and has no slug text field
7. Search by shop name, tap a shop, and confirm that shop's products appear
8. Optionally scan a shop QR, or open `retailshop://shop/<slug>`
9. Add the product to the cart, check out with pickup and COD, and confirm the order number
10. Open **Orders** and confirm the pending order
11. Open the shop, then **Shop account**, and confirm wallet and receivable are shown separately

A second shop must show an empty cart. Delivery checkout must ask for an address.

### Phase 10 pass rule

Phase 10 is manually accepted if a customer can open one shop, keep a shop-specific cart, submit a pending reserved order, track only their own orders, and see wallet and receivable separately. Android or iOS runtime can be marked pending on this Windows machine until the matching toolchain is available. The APIs and both native projects must still be present.

---

## Phase 11 — Order management, reservation lifecycle, and partial fulfilment

### What was done

- Staff order queue and order detail
- Confirm, reject, process, fulfil, and cancel
- Confirmed orders no longer auto-expire
- Partial fulfilment posts stock, receivable, and COGS only for fulfilled quantity
- Remaining quantity stays reserved until it is fulfilled or cancelled
- Status history with actor, time, and reason

### What is pending

- Pickup and delivery assignment
- Order payment recording and refunds
- Accounting journals
- Owner website order screens
- Staff mobile order screens

### How to test

Use Swagger at http://localhost:4000/api/docs. Open the **Orders** group.

#### 1. Create a pending order

Prepare a shop with stock `3` and a product priced `18000`. As a customer, submit quantity `2`. Owner `GET /api/v1/orders?status=pending` should show that order.

#### 2. Confirm and stop expiry

`POST /api/v1/orders/<orderId>/confirm`

```json
{
  "reason": "Stock checked"
}
```

Status should become `confirmed`. Reserved stock should stay reserved even if you later call reservation expire after the original window.

#### 3. Partial fulfilment

`POST /api/v1/orders/<orderId>/fulfil`

```json
{
  "lines": [{ "lineId": "<lineId>", "quantity": "1" }],
  "idempotencyKey": "fulfil-partial-1"
}
```

Expect status `partially_fulfilled`, posted amount `18000`, on-hand reduced by `1`, and reserved `1` left. Customer receivable should be `18000` and wallet still `0`. Repeat the same idempotency key. Posted amount must stay `18000`.

#### 4. Finish or cancel the remainder

Fulfil the last quantity `1`. Status should become `completed` and reserved should become `0`.

On a new confirmed order, `POST /api/v1/orders/<orderId>/cancel` with a reason should release reserved stock.

#### 5. Reject and permissions

A pending order can be rejected with a reason. Reserved stock should return to available.

Login as a cashier. `GET /api/v1/orders` should list the shop orders. Confirm should succeed.

A different shop owner should get HTTP 404 for this order id.

### Phase 11 pass rule

Phase 11 is manually accepted if staff can confirm an order so it no longer expires, partial fulfilment posts only the fulfilled quantity, cancel or reject releases leftover reserved stock, and a cashier can manage shop orders.

---

## Phase 12 — Pickup and delivery operations

### What was done

- Pickup and delivery jobs
- Staff and manual courier assignment
- Dispatch only after assignment
- Complete, partial handover, proof, failed delivery, and return-to-shop
- Configurable delivery fee

### What is pending

- Payment recording and refunds
- Accounting journals
- Owner website delivery screens
- Staff mobile delivery screens

### How to test

Use Swagger at http://localhost:4000/api/docs. Open the **Deliveries** group.

#### 1. Set a delivery fee

Owner `PATCH /api/v1/businesses/current/settings`

```json
{
  "delivery": { "feeMinor": 5000, "freeAboveMinor": 40000 }
}
```

A delivery order of goods `18000` should total `23000`. A delivery order of goods `54000` should have fee `0`.

#### 2. Pickup handover

Submit a pickup order, confirm it, mark processing, then ready. `GET /api/v1/deliveries` should show a pickup job. `POST /api/v1/deliveries/<id>/complete` should complete the order and deduct stock.

#### 3. Assign before dispatch

Submit a delivery order and confirm it. `POST /api/v1/orders/<id>/status` with `out_for_delivery` should fail until the job is assigned.

Assign a Delivery staff member:

```json
{
  "membershipId": "<delivery membership id>"
}
```

Then mark processing and out for delivery.

#### 4. Fail and return

As the assigned rider, `POST /api/v1/deliveries/<id>/fail` with a reason. Reserved stock should stay reserved. Then `POST /api/v1/deliveries/<id>/return`. The job should be `returned` and can be reassigned to a courier:

```json
{
  "courierName": "City Courier",
  "courierPhone": "03007654321",
  "courierReference": "CC-1"
}
```

#### 5. Permissions

A cashier `GET /api/v1/deliveries` should return HTTP 200. Another shop owner should get HTTP 404 for this job id. Delivery staff should see only jobs assigned to them.

### Phase 12 pass rule

Phase 12 is manually accepted if a delivery cannot go out unassigned, handover posts stock and receivable, failed delivery keeps unfulfilled reserved stock, and a cashier can manage delivery jobs.

---

## Phase 13 — Payments, webhooks, and refunds

### What was done

- Payment records for cash, bank, card, wallet, and other
- Full and partial collection against a posted unpaid order or sale
- Pending bank confirmation
- Payment proof upload and download
- Sandbox gateway intents and signed webhooks
- Refunds against the original payment

### What is pending

- Live JazzCash, Stripe, or another approved gateway
- Accounting journals
- Owner website payment screens
- Staff mobile payment screens

### How to test

Use Swagger at http://localhost:4000/api/docs. Open the **Payments** group.

Payments can be recorded only after an order is fulfilled or a credit sale has an unpaid amount. Checkout is still COD or pay-at-shop.

#### 1. Collect a fulfilled COD order

Submit, confirm, and fulfil a pickup order of `18000`. Then:

`POST /api/v1/payments`

```json
{
  "customerId": "<customer id>",
  "orderId": "<order id>",
  "method": "cash",
  "amountMinor": 18000,
  "idempotencyKey": "pay-order-01"
}
```

The order `paymentStatus` should become `paid`. Customer receivable should become `0`. Wallet should stay unchanged.

Send the same `idempotencyKey` again. The same payment id should come back.

#### 2. Partial payment

Pay `8000` first. The order should be `partially_paid`. Then pay the remaining `10000`. The order should become `paid`.

#### 3. Pending bank transfer

```json
{
  "customerId": "<customer id>",
  "orderId": "<order id>",
  "method": "bank",
  "amountMinor": 18000,
  "pending": true,
  "reference": "BANK-1"
}
```

Receivable should stay unpaid until `POST /api/v1/payments/<id>/confirm`.

#### 4. Sandbox webhook

`POST /api/v1/payments/intents` creates a pending gateway payment. Staff confirm of that payment should return HTTP 409.

`POST /api/v1/webhooks/sandbox` needs header `X-Sandbox-Signature` as HMAC-SHA256 hex of the raw JSON body. The default non-production secret is `sandbox-webhook-secret-not-for-production` unless `PAYMENT_WEBHOOK_SECRET` is set.

```json
{
  "eventId": "evt_1001",
  "paymentId": "<intent payment id>",
  "status": "paid",
  "amountMinor": 18000
}
```

A wrong signature should return HTTP 401. The same event sent twice should succeed the second time with `duplicate: true` and must not collect the money twice.

#### 5. Refund

`POST /api/v1/refunds`

```json
{
  "paymentId": "<paid payment id>",
  "amountMinor": 18000,
  "method": "cash",
  "reason": "Customer returned goods",
  "idempotencyKey": "refund-01"
}
```

Receivable should increase again by the refunded amount. A cashier refund should return HTTP 403.

#### 6. Permissions and isolation

A cashier can record a payment. Another shop owner should get HTTP 404 for this payment id.

### Phase 13 pass rule

Phase 13 is manually accepted if a fulfilled unpaid order can be collected in full or in part, a pending bank payment stays unpaid until confirm, a bad webhook is rejected, a duplicate webhook is ignored, a refund restores receivable, and a cashier cannot refund.

---

## Phase 14 — Expenses, cash, accounting, and reports

### What was done

- Default chart of accounts
- Automatic journals for stock, purchases, sales, orders, payments, and refunds
- Expenses and cash sessions
- Trial balance, profit and loss, balance sheet, and related reports

### What is pending

- Owner website accounting screens
- Staff mobile accounting screens
- Local legal review of tax and invoices

### How to test

Use Swagger at http://localhost:4000/api/docs. Open the **Accounting** group.

#### 1. Chart of accounts

`GET /api/v1/accounts` should list `1000` Cash, `1100` Receivable, `1200` Inventory, `4000` Revenue, `5000` COGS, and the other default accounts.

#### 2. Sale posts a balanced journal

Post opening stock, then a cash POS sale of `18000` with cost `12000`.

`GET /api/v1/reports/trial-balance` debit total should equal credit total.

`GET /api/v1/reports/profit-loss` should show revenue `18000` and profit `6000` if there are no other expenses.

#### 3. Expense

Create category `Rent`, then:

```json
{
  "categoryId": "<category id>",
  "branchId": "<branch id>",
  "amountMinor": 15000,
  "paymentAccount": "cash",
  "incurredOn": "2026-12-21",
  "note": "Shop rent"
}
```

Profit should fall by `15000`.

#### 4. Cash session

Open with `openingFloatMinor` `100000`. Record cash-in `5000`. Close with `countedCashMinor` `105000`. Variance should be `0`.

#### 5. Permissions

A cashier `GET /api/v1/reports/trial-balance` should return HTTP 403. Another shop owner should get HTTP 404 for this journal id.

## Phase 15 — owner and staff website

### What is implemented

- Login, register, forgot password, reset password, and staff invite acceptance
- Shop creation when the signed-in user has no membership
- Dashboard counters from the API
- Settings, branches, staff, catalogue, inventory, purchasing, POS, sales, orders, customers, wallets, payments, delivery, expenses, cash, accounting, reports, and audit
- Navigation hides screens the current role cannot open

### What is still pending

- Invoice numbering and a payment-method catalogue are not settings on the current API
- Android emulator still exits during or after app launch. The customer app was confirmed on USB phone `89herkpjvg8lpbuo`

### How to test it yourself

Start Mongo, the API, and the website:

```bash
npm run mongo:local
npm run dev:backend
npm run dev:web
```

Open `http://localhost:5173`.

#### 1. Owner dashboard

Register, create a shop, add a product, post opening stock, and complete a cash POS sale.

The dashboard should show that sale total. It should not invent extra numbers.

#### 2. Permissions

Invite a cashier from Staff. The development invite token is shown on screen.

Sign in as the cashier. Reports and Audit should be hidden. Opening `http://localhost:5173/audit` should say permission is denied. `GET /api/v1/audit` should return HTTP 403.

#### 3. Reports

As the owner, open Reports and run `sales-summary`. The note should say pending orders are excluded. `profit-loss` should match the posted sale.

#### 4. Audit

Open Audit after creating the shop. The list should include real actions such as business creation.

### Phase 15 pass rule

Phase 15 is manually accepted if the website shows real shop data, a cashier cannot open financial or audit screens, and dashboard numbers match posted sales.

---

## Phase 16 — owner and staff mobile workflows

### What is implemented

- After login the app opens the customer shop directory. A person with a business membership can switch to the staff workspace from Account
- A person who is both a customer and staff can switch between Shop as customer and Staff workspace
- Staff dashboard counters come from the live API
- Order queue, confirm, status changes, fulfilment, reject, and cancel appear only with the matching permissions
- Stock lookup, adjustments, and counts appear only with inventory permissions
- Delivery tasks, assignment, complete, fail, and return appear only with delivery permissions
- POS stays on the website. A mobile POS was not approved

### What is still pending

- Delivery proof images stay on the website; the phone records a proof note
- Android emulator still exits during or after app launch
- iOS runtime still needs a Mac

### How to test it yourself

Keep Mongo, the API, and Metro running. For a USB phone:

```bash
adb reverse tcp:4000 tcp:4000
adb reverse tcp:8081 tcp:8081
```

#### 1. Owner workspace

Sign in as a shop owner. The app should open the customer shop directory. Open **Account**, then **Open staff workspace**. Dashboard numbers should match the website. Open customer orders should not be counted as sales.

#### 2. Orders and stock

Open the **Orders** tab. Confirm a pending order. The status should change to confirmed. Open the **Stock** tab. The reserved quantity should include that order.

#### 3. Cashier permissions

Sign in as a cashier, then open the staff workspace. The workspace should show sales, payment, receivable, and open-order counters. **Orders** and **Delivery** tabs should be visible. **Stock** should stay hidden. `GET /api/v1/orders` for that cashier should return HTTP 200.

#### 4. Customer switch

From staff **More**, tap **Shop as customer**. The shop directory should open. **Account** should offer **Open staff workspace** again.

### Phase 16 pass rule

Phase 16 is manually accepted if an owner can see live dashboard, order, and stock data on the phone, a cashier can open Orders and Delivery, and a cashier cannot open stock actions.

### Phase 14 pass rule

Phase 14 is manually accepted if a cash sale produces a balanced trial balance, profit equals revenue minus COGS and expenses, a cash session can open and close, and a cashier cannot read financial reports.

---

## Phase 17 — live notifications

### What is implemented

- Order, payment, stock, delivery, sale, and cash changes write outbox rows
- A worker publishes those rows to Socket.IO rooms and in-app notifications
- Website **Notifications** lists the signed-in user's inbox
- Customer **Account → Notifications** and staff **More → Notifications** show the same inbox
- Preferences can turn push on or off
- Development and test use a sandbox push adapter
- Reconnect reloads HTTP records; missed socket messages are not treated as the source of truth

### What is still pending

- Live Android/iOS push waits for an approved FCM/APNs provider
- Email and SMS are not enabled
- iOS runtime still needs a Mac

### How to test it yourself

Keep Mongo, the API, and the website running. Restart the API if it was started before this phase so Socket.IO and the outbox worker are loaded. Restart the website so Vite proxies `/socket.io`.

#### 1. Owner inbox after a customer order

Sign in on the website as `owner.p16.20261221p16@example.com` / `Password123`. Open **Notifications**. On the phone, sign in as a customer, open **Phase Sixteen Shop**, and place a pickup order. Within a few seconds the website inbox should show a new order notification. Open **Orders** and confirm the same order is there. Sign in as a cashier for that shop. The cashier **Notifications** inbox and **Orders** tab should show the same new order.

#### 2. Customer inbox

On the phone, open **Account → Notifications**. The customer should see the order update. Mark it read. The unread state should clear.

#### 3. Isolation

Sign in as a different shop owner in another browser profile. That inbox must not show Phase Sixteen Shop orders.

#### 4. Preferences

Turn push off on the Notifications screen. In-app notifications should still appear.

#### 5. Swagger

Authorize with an access token. `GET /api/v1/notifications` should return the inbox. `POST /api/v1/devices` can register a sandbox token.

### Phase 17 pass rule

Phase 17 is manually accepted if a new order creates an in-app notification for the shop owner, the cashier, and the customer, another shop does not see that event, and the order itself remains readable over HTTP if the socket is disconnected.

---

## Phase 18 — what was implemented, in plain language

Phase 18 made the existing shop screens easier to use as lists grow. It did not add a new business module.

Now:

- Product, order, sale, customer, payment, and notification lists load a page at a time
- Catalogue and POS can search by product name or SKU
- The website has a skip link, visible keyboard focus, an offline banner, and a menu button on a narrow screen
- Mobile buttons and fields have accessibility labels, larger tap targets, and bottom safe-area padding
- English remains the only shipped language. Notification text falls back to English

Still pending:

- Urdu or any second language
- Pagination of every remaining list, such as purchases and audit
- Live push, email, and SMS providers
- Live JazzCash or Easypaisa payment until merchant credentials and a public return URL exist
- iOS runtime on a Mac

### How to test Phase 18 yourself

Use the Phase 16 owner account if it still exists:

- Email: `owner.p16.20261221p16@example.com`
- Password: `Password123`
- Shop slug: `phase-sixteen-shop`

Website: `http://localhost:5173`

#### 1. Catalogue search

1. Sign in and open **Catalogue**.
2. Search `TEA-16`. Green Tea should stay in the table.
3. Search `no-such-sku`. The table should show **No records yet.**

#### 2. Orders and notifications

1. Open **Orders**. Existing orders should still list, with Open working.
2. Open **Notifications**. The inbox should still load.

#### 3. POS search

1. Open **POS**.
2. Search `Green`. Green Tea · TEA-16 should appear.

#### 4. Keyboard and skip link

1. Press Tab until **Skip to main content** is focused.
2. Press Enter. The page should move to the main content.

#### 5. Offline banner

1. In the browser, go offline or disable the network.
2. The website should show **You are offline. Check the network and try again.**

#### 6. Swagger

Authorize with an access token.

- `GET /api/v1/products?page=1&limit=20` should return `meta.page`, `meta.limit`, and `meta.total`
- `GET /api/v1/products?q=TEA-16` should return Green Tea
- `GET /api/v1/products?limit=200` should return 400

#### 7. Mobile, if a phone is attached

Reload the app. Sign-in fields should be labeled. Order and notification lists should offer **Load more** when more than 20 rows exist. Shop catalogue search should filter by name or SKU.

### Phase 18 pass rule

Phase 18 is manually accepted if catalogue search finds a real product by SKU, list APIs return page metadata, keyboard users can skip to main content, and existing order and notification screens still load real data.

---

## Phase 19 — what was implemented, in plain language

Phase 19 checked the finished shop system more thoroughly. It did not add a new business module.

Now:

- Two customers racing for the last item can produce only one successful order
- The background worker expires pending orders after it releases their stock
- Staff expiry only affects the current shop
- Uploads must be real JPEG, PNG, WebP, or PDF files
- Public catalogue and webhook routes are rate limited
- A backup can be restored into a check database and counts compared
- Playwright can sign in, search the catalogue, open orders, and use the skip link
- Website sign-in now opens the shop after a successful login

Still pending:

- Live push, email, and SMS providers
- Encrypted off-site backups and a retention policy
- iOS runtime on a Mac
- Subscription billing

### How to test Phase 19 yourself

Use the Phase 16 owner account if it still exists:

- Email: `owner.p16.20261221p16@example.com`
- Password: `Password123`

Website: `http://localhost:5173`

Keep the API and website running.

#### 1. Sign in

1. Open the website and sign in.
2. The dashboard should open. You should not remain on the Sign in screen.

#### 2. Catalogue and skip link

1. Open **Catalogue** and search `TEA-16`. Green Tea should stay.
2. Use the skip link to move to main content.

#### 3. Backup and restore check

1. Run `npm run backup`.
2. Restore that folder into `retail_shop_restore_check` as described in `docs/backup-restore.md`.
3. Confirm user and order counts match, then drop the check database.

#### 4. Load check

Run `npm run load:check`. Health and public catalogue requests should return 200. The printed p50/p95 numbers are local timings only.

#### 5. Swagger

- Upload a text file as a product image. It should be rejected.
- `GET /api/v1/public/shops` still returns shops.

### Phase 19 pass rule

Phase 19 is manually accepted if sign-in opens the dashboard, catalogue search still finds a real product, a backup restore check matches live counts, and the load check completes without server errors.

---

## Phase 20 — what was implemented, in plain language

Phase 20 prepared the product for a later production host. It did not pick that host, deploy the app, or export an iPhone IPA.

Now:

- Production start refuses placeholder JWT and webhook secrets
- Health checks include live, ready, and process metrics
- The API shuts down cleanly on stop signals
- Swagger is hidden in production unless it is turned back on
- Docker, nginx, compose, and CI files are in the repo
- Deploy, operations, iOS export, and release-readiness runbooks are written
- Mobile release builds are documented to need a real HTTPS API URL

Still pending:

- Choosing a hosting provider, domain, and TLS certificates
- Building Docker images on a machine that has Docker
- Exporting an IPA on a Mac
- Live push, email, SMS, payment, and object-storage providers
- Encrypted off-site backups and a retention policy
- Live JazzCash or Easypaisa payment until merchant credentials and a public return URL exist

### How to test Phase 20 yourself

Keep the API running at `http://localhost:4000`.

#### 1. Health checks

Open these in the browser:

- `http://localhost:4000/health/live` should show `ok`
- `http://localhost:4000/health/ready` should show `ready`
- `http://localhost:4000/health/metrics` should show `mongoReady: true` and memory numbers

#### 2. Swagger still works locally

Open `http://localhost:4000/api/docs`. Local development still shows Swagger. Production hides it by default.

#### 3. Local CI command

Run `npm run ci`. Typecheck, tests, and builds should finish.

#### 4. Runbooks

Read `docs/deploy.md`, `docs/operations.md`, `docs/ios-release.md`, and `docs/release-readiness.md`. They should not name a production URL or claim that Docker or an IPA was built on this Windows machine.

#### 5. Docker

This machine does not have Docker. You cannot start `docker compose` here until Docker is installed. That is expected.

### Phase 20 pass rule

Phase 20 is manually accepted if the new health URLs respond, local Swagger still opens, `npm run ci` passes, and the runbooks stay honest about the missing host, Docker build, and IPA.

---

## Phase 21 — what was implemented, in plain language

Phase 21 added JazzCash and Easypaisa so a shop can receive customer payments. It did not add a paid library, and it does not charge shop owners a subscription.

Now:

- Customer checkout can choose JazzCash or Easypaisa, as well as COD and pay-at-shop
- Payment opens a web page, including from the mobile app WebView
- The order is marked paid only after the provider return is verified
- COD and pay-at-shop still work as before

Still pending:

- Your JazzCash and Easypaisa merchant credentials
- A public return URL the providers can reach
- An Android rebuild after the WebView library was added
- iOS `pod install` on a Mac

### How to test Phase 21 yourself

1. Put sandbox JazzCash or Easypaisa credentials in `apps/backend/.env` and restart the API.
2. Register those providers’ return URLs as `PUBLIC_API_ORIGIN` plus `/api/v1/payments/return/jazzcash` or `/easypaisa`.
3. In the mobile app, place an order and choose JazzCash or Easypaisa.
4. The WebView should open the payment page. After a sandbox payment, the order should show paid only if the return hash or confirmation succeeded.
5. Place a COD order and confirm it still stays unpaid until staff record payment.

Until credentials and a public return URL exist, checkout should refuse to start rather than pretend the payment succeeded.

### Phase 21 pass rule

Phase 21 is manually accepted if JazzCash or Easypaisa checkout opens, a verified sandbox return marks the order paid, and a failed or unverified return leaves the order unpaid.

---

## Later phases — what you will test when they are built

These are **not testable yet**. They are listed so you know what is pending.

| Phase | You will manually test |
|---|---|
| 3 | Done above |
| 4 | Done above |
| 5 | Done above |
| 6 | Done above |
| 7 | Done above |
| 8 | Done above |
| 9 | Done above |
| 10 | Done above |
| 11 | Done above |
| 12 | Done above |
| 13 | Done above |
| 14 | Done above |
| 15 | Done above |
| 16 | Done above |
| 17 | Done above |
| 18 | Done above |
| 19 | Done above |
| 20 | Done above |
| 21 | Done above |

## After every future phase

Each phase report should include:

1. What was implemented
2. What is still pending
3. Automated test result
4. Manual test steps like the Phase 2 list above
