# Assumptions and decisions

## Confirmed requirements

- Multi-tenant SaaS with server-enforced `businessId` and `branchId` isolation
- TypeScript on web, mobile, and backend
- React + Vite web; React Native CLI mobile; Express + MongoDB backend
- JWT access tokens with secure refresh/session handling
- MongoDB transactions; replica set or equivalent
- Append-only financial and stock ledgers
- PKR default currency; currency configurable per business
- Pakistan as the initial operating context; English first; tax and invoice configurable
- COD / pay-at-shop pending orders reserve stock for the business-configured period (default 30 minutes)
- Revenue and COGS post at fulfilment/handover, line by line for partial fulfilment
- Socket.IO and notifications are mandatory and were implemented in Phase 17 with a sandbox push adapter until a provider is approved
- JazzCash and Easypaisa are the selected shop collection providers. SMS, email, push, storage, and delivery providers are still unselected
- Shops are not charged a SaaS subscription. Customer payments to the shop can use JazzCash and Easypaisa hosted checkout. Only free libraries are used.

## Accepted planning assumptions

These were recommended in the approved Phase 0 plan and are treated as working decisions unless later corrected:

| Topic | Decision |
|---|---|
| Repository | npm workspaces monorepo: `apps/web`, `apps/mobile`, `apps/backend`, `packages/shared` |
| Mobile | One React Native CLI app with customer and staff experiences, shipping Android and iOS from the same codebase |
| iOS handoff | Windows is the current development OS; iOS native project, Podfile, permissions, and deep links are kept ready so a Mac can `pod install` and export an IPA |
| Staff auth | Email + password |
| Customer auth | Email or phone + password; OTP deferred until an SMS provider is approved |
| Negative stock | Disabled by default |
| Costing | Moving weighted average |
| Time zone default | `Asia/Karachi` |
| Money storage | Integer minor units (paisa) |
| Quantity storage | Decimal128 with unit-defined precision |
| Dev file storage | Local disk adapter behind `ObjectStorage` |
| UI libraries | MUI for web; React Native Paper for mobile, confirmed at scaffold time if a better fit appears |
| Web UI timing | Backend domain phases first; full owner web in Phase 15. A thin real-API shell in Phases 3–4 only if later approved |
| Node version | Pin Node 20 or 22 LTS before Phase 2 scaffolding |

## Unresolved, not blocking Phase 1

- MongoDB for development: Atlas versus a locally installed replica set (blocks Phase 2, not Phase 1)
- SMS/OTP, email, push, object storage, delivery partner
- Exact GST and legally required invoice format
- SaaS plans and pricing — shops are not charged for now
- Per-shop JazzCash and Easypaisa merchant accounts, needed later if the application is sold to other shop owners
- Default customer stock visibility (`exact`, `in_stock_out`, or `availability`); both exact and status modes must be supported
- Final iOS bundle identifier, Apple Developer team, and IPA export method (`app-store`, `ad-hoc`, or `development`)
- Production domain for iOS Universal Links

## Decisions that must not be made silently later

- Enabling negative stock
- Changing sale posting away from fulfilment
- Combining wallet and receivable into one customer balance
- Integrating a notification provider, or changing JazzCash / Easypaisa without approval
- Implementing subscription billing
- Claiming the system is legally tax-compliant
