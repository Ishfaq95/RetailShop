# ADR 001 — npm workspaces monorepo

## Status

Accepted for planning. Scaffold in Phase 2.

## Context

The repository is empty. The product has three TypeScript surfaces that must share tenant rules, permission keys, and API contracts.

## Decision

Use one repository with npm workspaces:

- `apps/web`
- `apps/mobile`
- `apps/backend`
- `packages/shared`

## Consequences

- Shared Zod schemas and error codes stay consistent
- One review history for cross-cutting security rules
- Mobile and web can release on different cadences later without splitting the contract source

## Alternatives rejected

- Separate repos now: higher contract drift risk and no existing deployment constraint that requires a split
- pnpm/yarn: not installed; npm is available
