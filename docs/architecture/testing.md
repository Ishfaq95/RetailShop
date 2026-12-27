# Testing strategy

## Goals

Protect tenant isolation, inventory concurrency, money correctness, and report reconciliation. A phase is not done because a screen renders.

## Layers

| Layer | Focus |
|---|---|
| Unit | Money, unit conversion, pricing, reservation math, weighted average, posting matrix, status transitions |
| Integration | Mongo transactions for reserve, fulfil, pay, wallet, receive, transfer |
| API | Auth, validation, pagination, idempotency, error envelope |
| Isolation | Cross-business and cross-branch denial; forged tenant ids |
| Concurrency | Last-item orders, double fulfilment, duplicate webhooks, double expiry |
| Accounting | Journals balance; statements match ledgers; reversals do not double count |
| Later E2E | Critical scenarios 1–20 from the master requirements |
| Phase 17 | Socket room isolation and outbox retry |

## Critical scenario mapping

| # | Scenario | First phase that must test it |
|---|---|---|
| 1 | Last available item, two orders | 6 / 10 / 19 |
| 2 | Cancel or expire releases once | 6 / 11 |
| 3 | Confirmed order does not expire | 11 |
| 4 | Partial payment then remainder | 9 / 13 |
| 5 | Wallet plus another method | 9 / 13 |
| 6 | Wallet and credit stay separate | 8 |
| 7 | Partial purchase receipt | 7 |
| 8 | Partial order fulfilment | 11 / 14 |
| 9 | Customer return restock or damage | 9 / 11 |
| 10 | Supplier return | 7 |
| 11 | Damage/loss adjustment | 6 / 14 |
| 12 | Branch transfer reconciles | 6 |
| 13 | Duplicate webhook | 13 |
| 14 | Payment fails after order create | 10 / 13 / 19 |
| 15 | Cross-tenant or branch access denied | 3 onward |
| 16 | Socket isolation | 17 |
| 17 | Notification provider down | 17 |
| 18 | Reversal/refund no double count | 9 / 13 / 14 |
| 19 | Suspended business | 3 / 19 |
| 20 | Reports reconcile | 14 / 15 |

## Tooling (from Phase 2)

- Backend: Vitest or Jest + Supertest against a transaction-capable MongoDB
- Shared package: unit tests for money and quantity helpers
- Web: unit tests plus Playwright for critical flows from Phase 19 (`npm run test:e2e`)
- Phase 20: `npm run ci` for typecheck, tests, and production builds. Docker image builds wait for a machine with Docker
- Mobile: unit tests for cart/business isolation; Android device tests on Windows when the SDK exists; iOS simulator/device tests and IPA export only on Mac

## Phase completion evidence

Each phase report lists commands run, results, and known gaps. Isolation tests are added as soon as the first tenant-owned resource exists.

After automated tests, update [docs/manual-testing.md](../manual-testing.md) with:

- what the phase implemented
- what is still pending
- step-by-step manual checks a person can run without reading the code
