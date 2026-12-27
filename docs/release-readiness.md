# Release readiness

Use this checklist before calling a build ready for customers. Completing the software phases is not the same as a production launch.

## Ready in the repository

- API, website, and Android/iOS app source for the shop workflows through Phase 21, including JazzCash and Easypaisa hosted checkout
- Production start refuses placeholder JWT and webhook secrets
- Health live/ready/metrics endpoints
- Graceful shutdown on `SIGTERM` / `SIGINT`
- Swagger off by default in production
- Dockerfiles, compose file, and nginx proxy config
- GitHub Actions workflow and local `npm run ci`
- Backup and restore scripts
- Deploy, operations, and iOS export runbooks

## Must be true before a public launch

- [ ] A hosting provider, domain, and TLS certificates are chosen
- [ ] Production secrets are generated and stored outside git
- [ ] MongoDB is a replica set with persistent disks
- [ ] Upload storage is persisted and included in backups
- [ ] Encrypted off-site backups and a retention period are configured
- [ ] `/health/ready` is wired to the load balancer
- [ ] Logs are collected from the API process
- [ ] CORS origin matches the real website
- [ ] Mobile release builds use the real HTTPS API URL
- [ ] Android release signing is configured
- [ ] iOS signing and IPA export succeed on a Mac
- [ ] JazzCash and Easypaisa merchant credentials and public return URLs are configured
- [ ] Push, email, and SMS providers are approved if those live channels are required
- [ ] Local tax and invoice review is complete before any legal compliance claim
- [ ] Shops are not charged a SaaS subscription

## Explicitly not done

- No production deploy has been performed
- Docker is not installed on the current Windows machine, so images were not built here
- No IPA was exported
- No hosting URL is recorded in this repo
- Shops are not charged a SaaS subscription
- Live JazzCash or Easypaisa payment still needs merchant credentials

## Local verification

```bash
npm run ci
```

That runs typecheck, unit/integration tests, and production builds of shared, backend, and website. It does not run Playwright, Android device tests, iOS builds, or Docker.

Playwright still needs the API and website running:

```bash
npm run test:e2e
```
