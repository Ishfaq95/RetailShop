# Web and mobile screen map

Every data screen must handle loading, empty, success, validation, network/offline, permission denied, and error states. No fake metrics or nonfunctional controls.

Phase 18 added website skip-to-content, keyboard focus styles, an offline banner, catalogue and POS search, and page controls on the main lists. Mobile added accessibility labels, 44px targets, bottom safe areas, and a tablet max width. English is still the only shipped language.

## Web — public and auth

- Owner/staff login, register business, accept staff invite, forgot password with Gmail OTP, then the OTP screen to enter the code and new password, session expired
- Customer login, register, forgot password with Gmail OTP, then the OTP screen to enter the code and new password

## Web — customer

- Shop list on visit, or the only available shop opens directly
- After a shop is chosen: Menu, Cart, Info, and Account tabs
- Product detail and checkout
- Branch address and delivery rules
- Shop account with wallet and receivable shown separately
- After login, the customer sees the shop wallet and any amount due in the header and on Account
- COD, pay-at-shop, JazzCash, and Easypaisa
- JazzCash and Easypaisa open the hosted payment page
- Order confirmation, status history, and order history
- Account and notifications inbox

## Web — owner and staff

| Area | Screens |
|---|---|
| Home | Role-appropriate dashboard with real posted figures |
| Settings | Business profile, slug/QR URL, currency, timezone, tax, reservation minutes, stock visibility, numbering, payment methods, delivery rules |
| Branches | List, create, edit, deactivate |
| Staff | Members, invites, roles, branch assignment |
| Catalogue | Categories, products, variants, units, conversions, prices, price history, images, name/SKU search, pagination |
| Inventory | Balances, movements, adjustments, counts, transfers |
| Purchasing | Suppliers, purchase orders, receipts, payments, returns, statements |
| POS | Product search, cart, customer attach, mixed payment, receipt, reprint |
| Sales | History, detail, returns, cancellations |
| Orders | Queue, detail, status actions, partial fulfilment |
| Customers | Profiles, receivables, statements |
| Wallets | Balance, top-up, ledger, authorized adjustment |
| Payments | List, detail, refunds, reconciliation |
| Delivery | Jobs, assignment, proof, failed delivery |
| Expenses | Categories, entries, attachments |
| Cash | Session open/close, cash in/out, reconciliation |
| Accounting | Chart of accounts, journals, trial balance, P&L, balance sheet, cash flow |
| Reports | Operational reports listed in the requirements |
| Notifications | In-app inbox, read/unread, and push preference |
| Audit | Sensitive action log |

Navigation hides screens the current permission set cannot use. The API still enforces the same rules.

## Mobile — customer

- Splash and auth
- Shop directory of active shops, with name search
- Scan shop QR, or open a shop from `retailshop://shop/<slug>`
- Category and product list for the selected shop
- Product detail with visibility-aware stock
- Business-specific cart
- Checkout: branch if needed, pickup or delivery, address, and COD, pay-at-shop, JazzCash, or Easypaisa
- JazzCash and Easypaisa open the web payment page in a WebView
- Order confirmation
- Order tracking and history
- Profile
- Shop account with wallet and receivable shown separately
- Notifications inbox with read/unread and push preference

Customer tabs after login: **Shops**, **Orders**, **Account**.

A cart cannot mix businesses. Switching shops switches carts. The home screen does not ask for a shop slug.

## Mobile — staff

- Login and business switch
- Operational dashboard snapshot
- Order queue and status actions
- Stock lookup and permitted adjustments
- Delivery tasks
- Notifications inbox
- POS-lite only if Phase 16 explicitly approves it

Staff tabs appear only when the current permission set can use them: **Home**, **Orders**, **Stock**, **Delivery**, **More**. POS stays on the website.

## Shared mobile shell

After login, the app opens the customer shop directory. A user who also has a business membership can switch to the staff workspace from Account. The client never grants itself staff permissions.

The same screens ship on Android and iOS. iOS must also handle safe areas, camera permission for QR shop open, and shop deep links. See [ios-handoff.md](ios-handoff.md).
