# Phase 21 — JazzCash and Easypaisa shop collections

## Decision

The earlier reading of “no paid subscription” was incomplete. The user clarified:

- Use free libraries only
- Use the app for their own business for now
- Do not charge shops a SaaS subscription
- When the product is sold later, shop owners receive customer payments through JazzCash and Easypaisa
- Payment checkout is a web page; the mobile apps open that page in a WebView

No paid billing SDK was added. JazzCash and Easypaisa are integrated with Node `crypto` and the providers’ hosted HTTP checkout pages.

## What I accomplished

- Added JazzCash and Easypaisa as customer order payment choices beside COD and pay-at-shop
- Added hosted checkout, hash verification, and return handling
- Served the payment page from the API so web and mobile WebView can open the same URL
- Confirmed an order only after a verified provider return
- Recorded a prepaid online payment as a customer advance until fulfilment posts the sale

## Implementation details

Customer checkout calls `POST /api/v1/customer/orders/:id/checkout`. The API returns `/pay/:token`. That page posts the hashed form to JazzCash or Easypaisa.

JazzCash returns are accepted only when the HMAC-SHA256 secure hash matches and the amount matches. Response code `000` marks the payment paid. Easypaisa returns are confirmed with Easypaisa before the payment is marked paid, except automated tests which use a test confirmation.

A client redirect alone does not mark payment successful. Merchant passwords and hash keys stay on the server. The public checkout JSON omits the JazzCash password; the HTML form still posts it to JazzCash because that hosted flow requires it.

If merchant credentials are missing, checkout returns a conflict instead of a fake success.

Live JazzCash or Easypaisa payment still needs the user’s merchant credentials and a return URL those providers can reach. Localhost cannot receive a live provider return.

## Database/API changes

- Order `paymentIntent` may be `jazzcash` or `easypaisa`
- Payments may store `checkoutToken`
- New endpoints: customer checkout, public checkout form, JazzCash return, Easypaisa return
- New pages: `GET /pay/:token`, `GET /pay/result`

## Testing performed

- Typecheck passed
- Backend tests: 71 passed, including JazzCash hash verification and hosted checkout
- Mobile tests: 6 passed
- Website unit tests: 2 passed
- Live JazzCash or Easypaisa payment was not run because merchant credentials are not in this environment
- Android WebView needs a native rebuild after adding `react-native-webview`
- iOS WebView needs a Mac `pod install`

## Remaining / known issues

- JazzCash and Easypaisa credentials are not configured on this machine
- Provider return URLs must be public before a real wallet payment can complete
- Per-shop merchant accounts for later resale are not configured; current credentials are server-wide for the owner’s own business
- SaaS subscription billing for charging shops remains out of scope
- COD and pay-at-shop still use the existing reservation window

## Next recommended step

Add JazzCash and Easypaisa sandbox credentials, register the return URLs, rebuild the Android app, and place a sandbox wallet payment.
