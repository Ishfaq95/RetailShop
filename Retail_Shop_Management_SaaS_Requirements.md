# Retail & Shop Management SaaS — Master Requirements

**Document purpose:** This is the single source of truth for Cursor. Read and understand the complete document before proposing architecture or writing code.

**Project status:** Requirements and planning stage. Do not start implementation immediately.

---

## 1. Cursor: mandatory working instructions

Follow this sequence exactly:

1. Read this entire document carefully.
2. Inspect the existing repository and identify its current structure, technologies, conventions, and completed work. Do not assume the repository is empty.
3. Convert the requirements into a clear, structured understanding. Identify missing, conflicting, ambiguous, or risky requirements.
4. Prepare a detailed implementation plan, including architecture, database design, API modules, application screens, dependencies, phases, testing, and deployment.
5. Present the plan and questions for approval. **Do not write or modify application code until the user approves the plan.**
6. After approval, implement only the approved phase. Do not attempt the whole product in one step.
7. At the end of each phase, run relevant checks/tests, report what is complete and what remains, update documentation, and wait for approval before moving to the next phase unless the user explicitly instructs otherwise.

### Non-negotiable engineering rules

- Build a production-minded system, not a demo or a collection of disconnected screens.
- Preserve existing project architecture, naming, styles, and conventions where practical. Do not replace working code or introduce a new architecture without explaining why and obtaining approval.
- Do not invent requirements or silently make important business decisions. List assumptions and ask concise questions when a decision affects correctness.
- Do not create fake buttons, hard-coded dashboard numbers, mock-only flows, or placeholder APIs presented as complete functionality.
- Complete each feature end-to-end where applicable: UI, validation, API, authorization, database, error handling, and tests.
- Use TypeScript across React, React Native, and Node.js.
- Prefer maintainable, modular code and avoid unnecessary dependencies.
- Enforce tenant and branch isolation on the server. Never trust a `businessId`, `branchId`, role, price, total, or permission supplied by the client without server-side verification.
- Use database transactions for critical multi-document operations. MongoDB must run as a replica set or another transaction-capable deployment.
- Financial and inventory records must be auditable. Never physically delete posted transactions; use reversal/correction entries.
- Use consistent API response and error formats, request validation, pagination, filtering, sorting, and documented endpoints.
- Include loading, empty, success, validation, offline/network, and error states in interfaces.
- Keep secrets and payment credentials on the server, encrypted/protected as appropriate. Never expose them in web or mobile apps.
- Add automated tests for critical business rules and concurrency-sensitive flows.
- Keep environment configuration documented in `.env.example`; never commit real secrets.
- Maintain project documentation as implementation evolves.

---

## 2. Product vision

Build a multi-tenant retail/shop management SaaS platform. Multiple independent businesses can register and operate their own shops within the platform. Each business manages products, stock, purchases, sales, customers, orders, payments, deliveries, expenses, accounting, and reports.

The system has three main application surfaces:

1. **Owner/staff web application** — business administration, inventory, purchasing, POS, order management, accounting, reports, and configuration.
2. **Customer mobile application** — customers discover shops, browse products and availability, place orders, pay, and track orders.
3. **Owner/staff mobile application** — mobile access to operational features for owners and authorized staff. This may share the same React Native app with role-based experiences if the architecture supports it cleanly.

The system must support both online orders and in-person/manual sales. A shop owner must be able to see a reliable picture of stock and money regardless of where a sale originated.

---

## 3. Target technology

Use these as preferred technologies, subject to repository inspection and approval:

### Web
- React + TypeScript
- Vite
- React Router
- Redux Toolkit for suitable client/global state
- TanStack Query for server state and caching
- Axios or an established equivalent API client
- React Hook Form + Zod
- A consistent component library/design system and responsive styling
- Recharts or an equivalent for reporting charts

### Mobile
- React Native CLI (not Expo as the default)
- TypeScript
- React Navigation
- Redux Toolkit where appropriate
- TanStack Query
- Shared API contracts and validation where practical
- Firebase Cloud Messaging or an approved push provider when notification phase begins

### Backend
- Node.js + Express + TypeScript
- MongoDB + Mongoose
- JWT-based authentication with secure refresh/session handling
- Centralized validation, authorization, error handling, and logging
- OpenAPI/Swagger API documentation

### Infrastructure/integrations
- MongoDB deployment supporting transactions
- Object storage for product images and documents (provider to be selected)
- Email/SMS/OTP provider to be selected if required
- Payment gateway provider to be selected
- Push notification provider to be selected
- Docker and CI/CD when deployment phase is reached
- Backups, monitoring, and operational logging

Do not add all integrations in the initial phase. Design clear integration boundaries so providers can be added later.

---

## 4. Repository and solution structure

Proposed high-level structure (adapt to existing repository after inspection):

```text
root/
  apps/
    web/          # React owner/staff portal
    mobile/       # React Native application(s)
    backend/      # Node.js API
  packages/
    shared/       # Shared types, schemas, constants where appropriate
  docs/
    requirements/
    architecture/
    database/
    api/
    decisions/
  PRS.md
  README.md
  .env.example
```

Do not force a monorepo if the current repository or deployment constraints make another structure more appropriate. Explain the trade-offs before changing structure.

---

## 5. Tenant, users, roles, and branches

### Multi-tenancy
- Multiple independent businesses use one SaaS platform.
- Every business-owned record must be scoped to its `businessId`.
- Branch-level records must also be scoped to the correct `branchId`.
- Tenant isolation must be enforced in backend services and database queries, not only in the UI.
- A user may be a member of more than one business.
- A global user identity can access multiple businesses according to separate memberships and permissions.

### Roles
Support at least:
- Platform administrator
- Business owner
- Business manager
- Staff/cashier
- Inventory/purchase staff
- Accountant
- Delivery staff
- Customer

Use role-based access control with permissions. Avoid scattering role-name checks throughout the code. Business owners can manage staff roles and permissions within their business, within platform limits.

### Branches
- A business may initially operate one branch.
- The architecture must support multiple branches without redesign.
- Stock, reservations, purchases/receipts, sales, cash sessions, and deliveries must be branch-aware where relevant.
- Product catalogue and default pricing may be business-level, with branch-specific overrides.
- Include branch-to-branch stock transfers with auditable transfer-out and transfer-in movements.

### Business onboarding and discovery
- Business registration/onboarding should create the business, owner membership, and initial branch safely.
- Each business should have a unique public shop slug/URL.
- Provide a QR-code-ready shop URL for customers to open the business catalogue.
- Customer accounts are public/global; one customer can shop at multiple businesses.
- Customer profile, wallet, ledger, and business relationship are business-specific.

---

## 6. Product catalogue, units, and pricing

Support general retail products; do not hard-code the system for one industry.

Product features:
- Name, description, images, category/subcategory
- SKU and optional barcode
- Active/inactive and customer visibility
- Variants/options where applicable (e.g. size, colour, packaging)
- Base unit and sale/purchase units
- Piece, weight, volume, and other configurable units
- Unit conversions (e.g. carton to pieces, kg to grams) with validation
- Decimal quantities where the unit requires it
- Cost information and cost history
- Business-level default selling price
- Optional branch-specific price overrides
- Price history and effective dates where needed
- Low-stock thresholds and reorder settings
- Optional tax configuration, subject to local legal/accounting requirements

Do not assume every product is sold as a whole number. Quantity and conversion precision must be designed deliberately.

---

## 7. Inventory and stock control

Inventory accuracy is a core requirement.

### Stock values
For each product and branch, maintain:
- Physical/on-hand quantity
- Reserved quantity
- Available quantity

**Available quantity = physical quantity − reserved quantity**

Do not allow negative available or physical stock by default. Any exceptional negative-stock policy must be an explicit business setting and must be reviewed because it affects costing and accounting.

### Stock movement ledger
Every stock change must create an immutable movement record with:
- Business and branch
- Product/variant
- Movement type
- Quantity and unit
- Before/after quantity where appropriate
- Source/reference document
- Cost information where relevant
- User/actor
- Timestamp
- Reason/notes

Movement types should cover:
- Opening stock
- Purchase receipt
- Sale/fulfilment
- Customer return
- Supplier return
- Damage
- Loss/shrinkage
- Manual adjustment
- Transfer in
- Transfer out
- Reversal/correction

### Manual adjustment and reconciliation
- Owner/authorized staff can increase or decrease stock.
- A decrease must capture a reason such as damage, loss, expiry, counting variance, or correction.
- Keep an audit trail of who changed it, when, and why.
- Support physical stock counts/reconciliation and record variances rather than silently overwriting balances.

### Reservations
- Online order submission should reserve stock atomically.
- Concurrent orders must not both reserve the same last available quantity.
- Reservation creation and order creation must succeed or fail consistently.
- Default reservation expiry: 30 minutes for eligible pending orders, configurable per business.
- Confirmed/processing orders must not expire automatically.
- Cancellation or expiry releases the reservation.
- Fulfilment consumes the reservation and deducts physical stock.
- Partial fulfilment must consume only the fulfilled quantity and retain/release the remainder according to order state.
- Define separate handling for cash-on-delivery/pay-at-shop and online prepayment during planning; do not silently assume payment timing.

---

## 8. Suppliers and purchasing

Support:
- Supplier profiles and contact details
- Supplier opening balance and ledger
- Purchase orders or direct purchase records
- Purchase invoice number/date and attachments
- Multiple products, quantities, units, rates, discounts, taxes, and totals
- Partial receiving of purchased goods
- Receiving stock into a selected branch
- Purchase payment: full, partial, or unpaid/credit
- Supplier outstanding balance
- Supplier returns and debit/credit adjustments
- Purchase history and supplier statements

Do not increase physical inventory merely because a purchase order was created. Stock should increase when goods are actually received, with a receipt/movement record.

---

## 9. Sales and POS

Support two sales sources:
1. Manual/in-store POS sale entered by owner or staff.
2. Customer online order.

Sales features:
- Product/variant lines, quantity, unit, selling price, discount, tax, and totals
- Customer optional for walk-in sales, required where needed for credit/account tracking
- Cash, bank/card, wallet, and other configured payment methods
- Split/mixed payments
- Fully paid, partially paid, and credit/unpaid sales
- Receipt/invoice generation and reprint
- Cashier/branch attribution
- Sales returns, refunds, and cancellations
- Immutable transaction history and reversal records

The server must calculate and validate all prices and totals. Never trust totals sent by the client.

Define carefully when a sale becomes a posted financial sale. Recommended default: post revenue and cost of goods sold when goods are fulfilled/handed over, with line-level handling for partial fulfilment. Confirm this in the architecture/business-rule plan before implementation.

---

## 10. Online shop and customer ordering

Customer-facing features:
- Public registration/login
- Browse businesses using unique shop URL or QR code
- Browse categories and products
- View price, images, product status, and stock availability/quantity according to business visibility settings
- Add items to a business-specific cart
- Select branch where applicable
- Choose pickup or delivery
- Submit order and receive confirmation
- Track order status
- View order history and receipts
- Pay using supported methods
- Contact/business information and configurable delivery details

A customer's cart must not mix products from different businesses in a single checkout unless a future explicit multi-vendor checkout feature is approved.

Business settings should control how much stock information customers see (e.g. exact quantity, in stock/out of stock, or availability status). The initial requirement is to support both exact quantity and availability/status visibility.

---

## 11. Orders and fulfilment

Keep order lifecycle and payment lifecycle separate.

Suggested order statuses:
- Draft (if needed)
- Pending
- Confirmed
- Preparing/Processing
- Ready for pickup
- Out for delivery
- Partially fulfilled
- Completed/Delivered
- Cancelled
- Rejected
- Expired

Suggested payment statuses:
- Unpaid
- Pending
- Partially paid
- Paid
- Failed
- Refunded
- Partially refunded

Requirements:
- Owner/staff can accept, reject, process, and fulfil orders.
- Record status history, actor, timestamp, and reason.
- Support partial fulfilment/delivery at line and quantity level.
- Cancellation releases active reservations and reverses relevant financial entries.
- Prevent duplicate order processing and duplicate payment posting.
- Use idempotency for operations that may be retried.
- Customer and owner should receive timely status updates through the notification system when that phase is implemented.

---

## 12. Customers, wallet, advances, and receivables

Use one global customer identity, with a separate customer relationship/profile per business.

Track:
- Business-specific customer details
- Orders and sales history
- Payment history
- Outstanding balance/receivable
- Wallet balance
- Wallet transaction history
- Customer statements

**Important accounting distinction:**
- A customer wallet balance/advance is money the business owes or holds for the customer; it is generally a liability.
- An unpaid/credit sale is money the customer owes the business; it is a receivable/asset.
- These are not the same balance and must not be combined or double-counted.

Wallet requirements:
- Top-up/advance
- Wallet payment against an order/sale
- Refund to wallet where permitted
- Adjustment with reason and authorization
- Immutable wallet ledger
- Business-specific wallet; never share wallet balance across businesses
- Prevent spending beyond available wallet balance unless an approved credit policy explicitly permits it

---

## 13. Payments and refunds

Support:
- Cash
- Bank transfer
- Card
- Wallet
- Other configurable/manual methods
- Online gateway payments through a provider-agnostic integration layer

Requirements:
- Payment records linked to the correct order/sale/customer/business.
- Full and partial payments.
- Payment references and proof/attachments where applicable.
- Payment confirmation/reconciliation.
- Failed, pending, reversed, and refunded states.
- Webhook signature verification and idempotent webhook processing for gateways.
- Gateway secrets remain server-side.
- Never mark an online payment successful based only on a client redirect or client claim.
- Refunds must reference original payments and create proper reversal/refund records.

Payment gateway/provider is not selected yet. Do not integrate a specific provider until the user approves one.

---

## 14. Delivery and pickup

Support:
- Customer pickup
- Business's own delivery staff
- Third-party delivery/manual courier
- Delivery address and contact details
- Delivery fee and fee rules
- Assignment and reassignment
- Delivery status and proof of completion where appropriate
- Failed delivery, return-to-shop, and cancellation handling
- Partial delivery where an order is partially fulfilled

Delivery provider integration is optional and must be selected later. The initial architecture should support manual delivery management.

---

## 15. Expenses, cash management, and accounting

The system must preserve reliable financial records.

### Expenses and cash
- Expense categories
- Expense entries with amount, date, branch, payment account, notes, attachments, and creator
- Cash/bank/payment accounts
- Cash drawer/session opening and closing
- Cash-in/cash-out and reconciliation
- Branch-level cash tracking

### Accounting
Use a double-entry accounting model rather than calculating profit from simple sales-minus-purchases totals.

Support:
- Chart of accounts
- Journal entries and journal lines
- Debit/credit validation
- Posting source/reference
- Reversals and adjustments
- Trial balance
- Profit and loss
- Balance sheet
- Cash flow
- Customer receivables
- Supplier payables
- Wallet/customer advance liabilities
- Inventory asset
- Revenue, discounts, taxes, expenses, and cost of goods sold

Recommended costing method: **moving weighted average cost**. Validate and document how it handles purchase receipts, returns, damage/loss, adjustments, transfers, and partial fulfilment before implementation.

Create and approve a posting matrix for key events before implementing accounting:
- Purchase receipt
- Purchase payment
- Sale/fulfilment
- Customer payment
- Wallet top-up
- Wallet usage
- Customer refund
- Supplier payment/return
- Expense
- Stock loss/damage
- Branch transfer

Accounting, tax, and invoice requirements must be reviewed against applicable local rules before production use. Do not present the system as legally compliant without that review.

---

## 16. Reports and dashboard

Provide role-appropriate dashboards and filters by date range, branch, product, category, customer, supplier, and payment method where relevant.

Reports should include:
- Sales summary and detail
- Manual vs online sales
- Sales by product/category/branch/staff
- Purchases and supplier balances
- Stock on hand, reserved, and available
- Low/out-of-stock products
- Stock movement and adjustment/loss
- Inventory valuation
- Orders and fulfilment
- Payments, refunds, and outstanding collections
- Customer ledger and wallet statements
- Supplier ledger and statements
- Expenses
- Gross profit and net profit
- Cash/bank summary and cash closing
- Trial balance, profit and loss, balance sheet, and cash flow

Reports must use correct posted/fulfilled data and clearly state whether pending/unfulfilled transactions are included. Avoid double counting partial fulfilment, payments, refunds, and reversals.

---

## 17. Notifications and real-time updates — required, but implement later

**This capability is mandatory and must not be forgotten. It is intentionally scheduled for a later implementation phase, not the initial foundation.**

The architecture and planning must account for notifications and real-time updates from the beginning, while actual socket and notification implementation should happen in the designated later phase.

### Socket / real-time requirements
Use Socket.IO or another approved real-time technology after evaluating the repository and deployment needs.

Potential real-time events:
- New customer order for the business
- Order accepted/rejected/status changed
- Order ready/out for delivery/delivered
- Stock changed where live refresh is useful
- Payment status changed
- Staff operational updates
- Relevant dashboard counters

Security requirements:
- Authenticate socket connections.
- Authorize users against business membership, branch access, and permissions.
- Use tenant-scoped rooms; never broadcast one business's events to another business.
- Validate event payloads and avoid trusting client-supplied tenant identifiers.
- Handle reconnects and missed events safely. The database remains the source of truth; sockets are a delivery mechanism, not the transaction record.
- Do not expose sensitive payment/customer data in broad events.

### Notification requirements
Plan for:
- In-app notifications
- Push notifications for mobile
- Email/SMS/OTP only if approved providers and use cases are selected
- Notification preferences and user/device token management
- Read/unread state where appropriate
- Retry/failure tracking
- Notification templates and localization readiness
- Event-to-notification mapping
- Deep links into the relevant order or screen

Use a reliable event/outbox-style approach for important notifications so a committed order/payment change is not lost if a socket or provider is temporarily unavailable. Avoid sending duplicate notifications on retries.

### Planned timing
- Phase 0/1: design the event catalogue, security model, integration boundaries, and data model implications only.
- Later dedicated phase: implement socket infrastructure, authenticated tenant-scoped rooms, event publishing/consumption, in-app notifications, push notifications, delivery/retry handling, and tests.
- Earlier phases may expose clean domain events/interfaces, but do not prematurely build a full notification platform unless approved.

---

## 18. Audit, security, and data integrity

- Password hashing and secure authentication/session lifecycle.
- Role/permission checks on every protected server operation.
- Tenant and branch isolation tests.
- Rate limiting and abuse protection on authentication and public endpoints.
- Input validation and output sanitization.
- Secure file upload validation and access control.
- Audit logs for sensitive actions, including stock adjustments, price changes, role changes, refunds, payment changes, and accounting entries.
- Financial and stock ledgers are append-only; corrections use reversal entries.
- Use database indexes for tenant, branch, status, date, and common lookup fields.
- Use transactions and concurrency controls for stock reservation, payment posting, wallet use, and financial posting.
- Idempotency for payment callbacks and retryable state-changing operations.
- Backups, restore testing, retention, and disaster recovery planning.
- Privacy, consent, data export, account deletion/anonymization, and retention rules must be planned before production.
- Keep an audit trail without exposing sensitive secrets or unnecessary personal data.

---

## 19. SaaS platform and subscription readiness

The platform should be designed so SaaS plans and subscriptions can be added without redesign.

Potential future controls:
- Business subscription plans
- Trial, active, past-due, suspended, and cancelled states
- Feature/usage limits
- Billing history and invoices
- Platform-level subscription administration

Do not implement subscription billing until the user approves the business model, plans, pricing, and payment provider. Keep platform administration separate from each business's operational data.

---

## 20. Configuration and unresolved provider/legal choices

Make business-level settings configurable where appropriate:
- Currency (PKR as initial default; currency configurable per business)
- Time zone and date/time display
- Tax and invoice settings
- Reservation duration and expiry rules
- Customer stock visibility
- Branch settings
- Payment methods
- Delivery rules and fees
- Receipt/invoice numbering
- Notification preferences

Do not assume the following choices are finalized:
- Payment gateway
- SMS/OTP provider
- Email provider
- Push notification provider
- Object/file storage provider
- Delivery partner integration
- Tax treatment and legally required invoice format
- SaaS subscription plans/pricing
- Whether online orders using cash-on-delivery reserve stock for the full default period or follow a different rule

During planning, identify which decisions block a phase and ask only the most important questions. Do not block architecture planning for choices that can safely remain provider-agnostic.

---

## 21. Suggested implementation phases

Cursor must review and refine these phases based on repository inspection. Do not start all phases together.

| Phase | Scope |
|---|---|
| 0 | Repository audit, requirement analysis, risks, assumptions, and implementation roadmap |
| 1 | System architecture, tenant model, database schema, relationships, indexes, business rules, API contracts, and event/notification design |
| 2 | Backend foundation, configuration, logging, validation, error handling, authentication |
| 3 | Platform admin, business onboarding, business membership, and branch foundation |
| 4 | Roles, permissions, staff management, and authorization tests |
| 5 | Product, category, variant, unit, conversion, and pricing |
| 6 | Inventory ledger, stock balances, adjustment, reconciliation, reservation engine, and concurrency tests |
| 7 | Suppliers, purchase records, partial receiving, supplier payments, and supplier ledger |
| 8 | Customer profiles, customer ledger, wallet, and advances |
| 9 | Manual sales/POS, receipts, mixed payments, credit sales, returns, and cancellation |
| 10 | Customer mobile experience, business discovery, catalogue, cart, and checkout |
| 11 | Order management, reservation lifecycle, partial fulfilment, and order history |
| 12 | Pickup and delivery operations |
| 13 | Payment abstraction, selected gateway integration, webhook verification, reconciliation, and refunds |
| 14 | Expenses, cash management, accounting posting matrix, double-entry ledger, and financial reports |
| 15 | Owner/staff web dashboard, operational screens, and reports |
| 16 | Owner/staff mobile workflows and role-based mobile experience |
| 17 | **Real-time and notifications:** Socket.IO, authenticated tenant-scoped rooms, domain events, in-app notifications, push notifications, retries/outbox, and tests |
| 18 | Advanced features, performance, accessibility, localization, and UX refinement |
| 19 | End-to-end QA, security review, load/concurrency testing, backup/restore validation |
| 20 | Production deployment, monitoring, CI/CD, operational runbooks, and release readiness |
| 21 | SaaS subscription/billing implementation after business model approval |

Phases may be split into smaller tasks. A phase is not complete merely because its UI exists; its business logic, API, persistence, authorization, and tests must be complete.

---

## 22. Critical end-to-end scenarios to design and test

The plan must explicitly cover these cases:

1. Two customers attempt to order the last available item at the same time; only valid reservations succeed.
2. An order is cancelled or expires; its reservation is released exactly once.
3. A confirmed/processing order does not expire automatically.
4. A customer pays partially, then pays the remaining amount later.
5. A customer uses wallet funds plus another payment method.
6. A customer has both wallet advance and unpaid credit balance; the two remain separate.
7. A purchase is recorded but only part of the goods arrive; only received goods increase stock.
8. A customer receives only part of an order; stock, revenue, COGS, payment, and remaining quantities stay consistent.
9. A delivered item is returned and is either restocked or marked damaged based on disposition.
10. A supplier return reduces stock and updates the supplier balance correctly.
11. An owner records missing/damaged stock; the movement and financial impact are auditable.
12. A branch transfers stock to another branch; both sides reconcile.
13. A payment gateway sends the same webhook more than once; it is processed idempotently.
14. A payment fails after an order is created; order and reservation follow the approved policy.
15. A staff member tries to access another business or an unauthorized branch; access is denied.
16. A socket event is emitted for one business; users in another business cannot receive it.
17. A notification provider is unavailable; the committed business transaction remains safe and notification delivery can retry.
18. A reversal/refund is posted; original records remain available and reports do not double count.
19. A business is suspended; platform policy controls access without corrupting its financial records.
20. Reports reconcile to underlying posted transactions and ledger balances.

---

## 23. Required planning deliverables before coding

After reading this file and auditing the repository, Cursor must produce:

1. **Repository audit:** current structure, technologies, existing features, strengths, gaps, and risks.
2. **Requirements interpretation:** functional modules, user roles, permissions, and main workflows.
3. **Assumptions and open questions:** clearly separate confirmed requirements from assumptions.
4. **Architecture proposal:** application boundaries, backend modules, shared code, integrations, and deployment shape.
5. **Tenant and branch isolation design:** how every request and query is scoped and tested.
6. **Database design:** collections, key fields, relationships/references, indexes, unique constraints, and lifecycle/ledger strategy.
7. **Business rules:** stock, reservations, costing, payments, wallet, receivables, fulfilment, returns, and accounting.
8. **API plan:** endpoint groups, key request/response contracts, authentication, authorization, idempotency, and error conventions.
9. **Web/mobile screen map:** screens by role and module, including important states.
10. **Socket and notification design:** event catalogue, room strategy, authorization, outbox/retry model, provider boundaries, and the later implementation phase.
11. **Testing strategy:** unit, integration, API, tenant-isolation, accounting, and concurrency tests.
12. **Phase-by-phase implementation plan:** dependencies, deliverables, acceptance criteria, and estimated complexity.
13. **Risk register:** technical, security, accounting, operational, and product risks.
14. **Approval questions:** only decisions that genuinely require the user's input before the next step.

Do not start coding in this first response. Present the deliverables in a readable structure and wait for approval.

---

## 24. Definition of done for every feature

A feature is complete only when:
- Requirements and acceptance criteria are clear.
- UI is implemented for the relevant role(s).
- Backend endpoint/service and database persistence are implemented.
- Authentication, tenant isolation, branch scope, and permissions are enforced.
- Input validation and meaningful error handling exist.
- Loading, empty, success, and failure states are handled.
- Critical business rules and edge cases are tested.
- API and relevant technical documentation are updated.
- No fake data or nonfunctional controls remain in the delivered scope.
- The phase report lists changed files/modules, tests run and results, known limitations, and next steps.

---

## 25. Required phase completion report

Use this format after each approved phase:

### Phase [number] — [name]

**What I accomplished**
- ...

**Implementation details**
- ...

**Database/API changes**
- ...

**Testing performed**
- ...

**Delivered**
- ...

**Remaining / known issues**
- ...

**Next recommended phase**
- ...

Wait for user approval before starting the next phase.

---

# First task for Cursor

**Perform Phase 0 only.**

Read this document completely, inspect the repository, understand the product, and prepare all planning deliverables listed in Section 23. Refine the proposed phases and identify dependencies. Pay particular attention to multi-tenant security, inventory concurrency, financial correctness, and the fact that Socket.IO and notifications are mandatory but intentionally scheduled for a later dedicated phase.

**Do not create or modify application code, database schemas, migrations, or production configuration during Phase 0.** You may create or update planning documents only if the user approves that approach; otherwise present the plan in your response first.

At the end, clearly state:
- What you understood
- What you found in the repository
- Your recommended architecture and phased plan
- Critical risks and unresolved decisions
- What approval you need to proceed

Then stop and wait for the user's approval.
