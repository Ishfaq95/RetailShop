# Mobile shop directory redesign

The customer app no longer starts by asking for a shop slug. After login, the customer sees active shops from `GET /api/v1/public/shops`, taps a shop, and buys from that shop.

QR scan and `retailshop://shop/<slug>` still open the matching shop. Carts still cannot mix shops. Opening another shop switches carts.

## Customer flow

1. Sign in or register
2. Browse or search active shops
3. Open a shop catalogue
4. Open a product, add it to the cart, check out, and confirm the order
5. Use **Orders** and **Account** from the bottom tabs

Shop cards show the real shop name, currency, and branch text. There is no logo field yet, so the app does not invent images or ratings.

## Staff flow

Staff keep the same permissions and live APIs. The workspace uses bottom tabs:

- **Home** — dashboard cards
- **Orders** — if the role can read orders
- **Stock** — if the role can read inventory
- **Delivery** — if the role can read or update deliveries
- **More** — business switch, Shop as customer, and sign out

Tabs the current permission set cannot use stay hidden. POS stays on the website.

## Native rebuild

React Navigation needs a native rebuild on Android. On a Mac, run `pod install` in `apps/mobile/ios` before building iOS.

USB debugging still uses `http://127.0.0.1:4000` with `adb reverse` for ports `4000` and `8081`.

On this Windows PC, Android native builds use CMake 3.31.6 so gesture-handler objects stay inside the Windows path limit.

## Phone check

On USB phone `89herkpjvg8lpbuo`, a signed-in customer saw the shop directory, searched for Phase Sixteen Shop, opened it, and saw Green Tea at PKR 120.00. Cashier Two opened the staff workspace and saw Home and More only. Phase Sixteen Owner saw live dashboard cards and the Orders, Stock, and Delivery tabs.
