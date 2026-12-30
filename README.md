# Retail Shop Management SaaS

Multi-tenant retail platform for shops: catalogue, inventory, purchasing, POS, online orders, customers, payments, and accounting.

## Status

The planned application phases are built. JazzCash and Easypaisa hosted checkout are in place for shop collections. Shops are not charged a SaaS subscription. Merchant credentials are still needed before a live wallet payment can complete.

## Start here

1. [Master requirements](Retail_Shop_Management_SaaS_Requirements.md)
2. [Product summary](PRS.md)
3. [Phase 0 report](docs/phase-0-report.md)
4. [Phase 1 report](docs/phase-1-report.md)
5. [Architecture overview](docs/architecture/overview.md)
6. [Implementation roadmap](docs/architecture/roadmap.md)
7. [iOS and Mac handoff](docs/architecture/ios-handoff.md)
8. [Local development](docs/development.md)
9. [Phase 2 report](docs/phase-2-report.md)
10. [Phase 3 report](docs/phase-3-report.md)
11. [Phase 4 report](docs/phase-4-report.md)
12. [Phase 5 report](docs/phase-5-report.md)
13. [Phase 6 report](docs/phase-6-report.md)
14. [Phase 7 report](docs/phase-7-report.md)
15. [Phase 8 report](docs/phase-8-report.md)
16. [Phase 9 report](docs/phase-9-report.md)
17. [Phase 10 report](docs/phase-10-report.md)
18. [Phase 11 report](docs/phase-11-report.md)
19. [Phase 12 report](docs/phase-12-report.md)
20. [Phase 13 report](docs/phase-13-report.md)
21. [Phase 14 report](docs/phase-14-report.md)
22. [Phase 15 report](docs/phase-15-report.md)
23. [Phase 16 report](docs/phase-16-report.md)
24. [Manual testing guide](docs/manual-testing.md)
25. [Phase 17 report](docs/phase-17-report.md)
26. [Phase 18 report](docs/phase-18-report.md)
27. [Phase 19 report](docs/phase-19-report.md)
28. [Phase 20 report](docs/phase-20-report.md)
29. [Phase 21 report](docs/phase-21-report.md)
30. [Deployment runbook](docs/deploy.md)
31. [Release readiness](docs/release-readiness.md)

## Local backend

```bash
npm install
npm run mongo:local
npm run build --workspace=@retail/shared
npm run dev:backend
```

Copy `.env.example` to `apps/backend/.env` and set a strong `JWT_ACCESS_SECRET` before starting the API.

## Confirmed planning decisions

- Pakistan-first, PKR default, English first
- COD / pay-at-shop uses the same pending reservation window as other pending orders
- Revenue and COGS post at fulfilment
- Moving weighted average cost
- Negative stock disabled by default
- Socket.IO and notifications designed now, implemented in Phase 17
- Phase 18 added list pagination, catalogue search, and accessibility/UX states. English remains the only shipped language
- Phase 19 added QA, security fixes, concurrency checks, backup/restore scripts, and a Playwright website flow
- Phase 20 added production config guards, health metrics, Docker/CI files, and operational runbooks. No production host is selected
- Phase 21 added JazzCash and Easypaisa hosted checkout with a web payment page and mobile WebView. Shops are not charged a SaaS subscription
- One React Native app for Android and iOS; Windows development, Mac `pod install` and IPA export

## Owner website

```bash
npm run dev:web
```

Open `http://localhost:5173`. The page proxies API calls to `http://localhost:4000`.

## Customer website

```bash
npm run dev:customer-web
```

Open `http://localhost:5174`. Customers sign in, choose a shop, and place an order. The page proxies API calls to `http://localhost:4000`.

## Customer mobile app

```bash
npm start --workspace=@retail/mobile
```

See [apps/mobile/README.md](apps/mobile/README.md). Android needs JDK and the Android SDK. iOS needs a Mac and `pod install`.

## Next step

Add JazzCash and Easypaisa sandbox credentials before a live wallet payment. The owner website is at `http://localhost:5173` after `npm run dev:web`.
