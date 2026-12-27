# Risk register

| ID | Area | Risk | Impact | Mitigation |
|---|---|---|---|---|
| R1 | Environment | No MongoDB, Docker, Android SDK, Xcode, or CocoaPods on the current Windows machine | Phase 2 blocked; Android runtime and all iOS builds blocked | Choose Atlas or install a replica set before Phase 2; install Android toolchain before Phase 10 device testing; use a Mac for `pod install`, iOS run, and IPA export |
| R2 | Runtime | Node 24 vs React Native support | Mobile builds fail or behave unexpectedly | Pin Node 20 or 22 LTS in engines / `.nvmrc` |
| R3 | Security | Client-supplied `businessId` / `branchId` trusted by a handler | Cross-tenant data leak | Server tenant context only; isolation tests on every protected module |
| R4 | Inventory | Two orders reserve the last unit | Oversell | Transaction + conditional balance update; concurrency tests |
| R5 | Inventory | Expiry and confirm race; double release | Stock drift | Status-conditional updates; exactly-once release |
| R6 | Accounting | Wallet and receivable mixed | Wrong customer position and balance sheet | Separate ledgers and UI balances |
| R7 | Accounting | Posting at order create or payment instead of fulfilment | Revenue/COGS mismatch with stock | Fulfilment posting rule; partial line posting |
| R8 | Accounting | Reports count pending, reversed, or partial docs twice | Unreliable profit and stock | Posted/fulfilled filters; reconciliation tests |
| R9 | Legal | Configurable tax treated as compliance | Production/legal exposure | Explicit non-compliance statement; local review before go-live |
| R10 | Integrations | Hard-coded provider | Rework and secret leakage | Adapter interfaces; secrets server-side only |
| R11 | Product | Mobile scope expands into full POS too early | Delay and duplicated UI | Staff mobile is operational subset; POS-lite only if Phase 16 approves |
| R12 | Notifications | Fire-and-forget send after commit | Lost or duplicate alerts | Outbox in Phase 17; earlier phases emit domain events only |
| R13 | Process | No git repository | Unreviewable changes | Initialize git before Phase 2 scaffolding |
| R14 | Security | Secrets committed or shipped to clients | Credential theft | `.env.example` only; gateway keys never in web/mobile |
| R15 | Operations | Suspended business writes continue or records are deleted | Corrupt financial history | Status gate on writes; records retained |
| R16 | Costing | Transfers, returns, or zero-qty receipts mishandle average cost | Wrong inventory valuation and COGS | Documented weighted-average rules; unit tests |
| R17 | Quantity | Integer-only quantities | Cannot sell weight/volume goods | Decimal128 + unit precision |
| R18 | Payments | Success marked from client redirect | False paid orders | Webhook/server confirmation only |
| R19 | Mobile | Android-only React Native project or Android-only native modules | iOS rewrite later; IPA blocked | Keep `ios/` in the repo from Phase 10; require iOS support for every native dependency |
| R20 | Mobile | Missing Info.plist permission strings, signing, or APNs setup | App Store rejection or push failure | Follow [ios-handoff.md](../architecture/ios-handoff.md) before Mac archive |
| R21 | Mobile | Claiming iOS/IPA success from Windows | False release readiness | iOS runtime and IPA export are Mac-only acceptance steps |
