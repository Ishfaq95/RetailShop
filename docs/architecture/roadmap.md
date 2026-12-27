# Implementation roadmap

Complexity: S / M / L / XL. A phase is complete only when business logic, API, persistence, authorization, and tests for that scope are done. UI alone is not completion.

Each phase ends with the required phase report and waits for approval unless the user explicitly instructs otherwise.

## Phase list

| Phase | Scope | Complexity | Depends on |
|---|---|---|---|
| 0 | Audit, analysis, risks, roadmap | M | Requirements |
| 1 | Architecture, schema, rules, API contracts, event design | M | Phase 0 approval |
| 2 | Backend foundation, auth, config, logging, validation | L | Phase 1; transaction-capable MongoDB; git; Node LTS |
| 3 | Platform admin, onboarding, membership, branches | L | Phase 2 |
| 4 | Roles, permissions, staff, authorization tests | M | Phase 3 |
| 5 | Products, categories, variants, units, pricing | L | Phase 4 |
| 6 | Inventory ledger, balances, adjustments, counts, reservations | XL | Phase 5 |
| 7 | Suppliers, purchases, partial receiving, supplier ledger | L | Phase 6 |
| 8 | Customers, receivables, wallet, advances | L | Phase 4; Phase 6 for later order coupling |
| 9 | POS, receipts, mixed payments, credit, returns | XL | Phases 6–8 |
| 10 | Customer mobile catalogue, cart, checkout | XL | Phases 5–6; Android toolchain on Windows; iOS project generated even if runtime verification waits for Mac |
| 11 | Order management, reservation lifecycle, partial fulfilment | L | Phases 9–10 |
| 12 | Pickup and delivery operations | M | Phase 11 |
| 13 | Payment abstraction, webhooks, refunds; gateway only after selection | L | Phases 9 and 11 |
| 14 | Expenses, cash, posting matrix, double-entry, financial reports | XL | Phases 7–9 and 13; posting matrix approval |
| 15 | Owner/staff web dashboard, operational screens, reports | XL | Corresponding APIs from Phases 3–14 |
| 16 | Owner/staff mobile workflows | L | Phase 15 APIs; Android and iOS targets of the same app |
| 17 | Socket.IO, tenant rooms, outbox, in-app and push notifications | L | Stable domain events; push provider for mobile push |
| 18 | Performance, accessibility, localization, UX refinement | M | Phases 15–17 |
| 19 | E2E QA, security review, load/concurrency, backup/restore | L | Feature-complete core |
| 20 | Production deployment, monitoring, CI/CD, runbooks | L | Phase 19 |
| 21 | Shop collections through JazzCash and Easypaisa; no SaaS subscription charges | L | User selected free hosted checkout; shops are not billed |

## Refinement versus the original list

- Backend domain phases 2–14 stay ahead of the full web UI so screens cannot become mock-only.
- Phase 15 may be split by module (catalogue UI after Phase 5, inventory UI after Phase 6, and so on) if earlier visual progress is approved, but each screen must use real APIs.
- Phase 13 delivers the payment abstraction and manual methods even if no gateway is selected. Live gateway work waits for provider approval.
- Phase 17 remains the only phase that builds Socket.IO and the notification platform.
- Mobile work is never Android-only. Phase 10 creates the iOS project and configuration described in [ios-handoff.md](ios-handoff.md).

## Hard blockers

- Transaction-capable MongoDB before Phase 2
- Android SDK / JDK before Phase 10 Android runtime testing
- iOS native project must be generated in Phase 10; Mac, Xcode, and CocoaPods are required before iOS runtime testing or IPA export
- Named payment provider before live Phase 13 gateway integration
- Approved posting matrix before Phase 14 implementation
- Push provider before Phase 17 mobile push; iOS also needs APNs configuration
- Apple Developer signing assets before a distributable IPA
- Local tax/invoice review before production claims of compliance

## Phase 1 acceptance

Reviewable documents covering tenant isolation, collections and indexes, ledgers, reservations, wallet versus receivable, API conventions, posting matrix draft, screen map, later socket/notification design, and iOS/Mac handoff. No application runtime code.
