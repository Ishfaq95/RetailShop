# ADR 002 — iOS is a first-class mobile target

## Status

Accepted.

## Context

Current development is on Windows. iOS builds require macOS, Xcode, and CocoaPods. The product still needs an iPhone app and a later IPA.

## Decision

- Use React Native CLI with both `android/` and `ios/` committed
- Keep shared TypeScript for customer and staff experiences
- Configure iOS permissions, deep links, bundle identifier, and CocoaPods during mobile implementation, not after Android is finished
- Produce the IPA only on Mac after `pod install`

## Consequences

- Windows work must avoid Android-only native modules
- Phase reports must not claim iOS runtime verification unless it ran on Mac
- Mac handoff is an install-and-sign exercise, not a second mobile rewrite

## Alternatives rejected

- Android-only until the end: forces a late iOS port
- Expo as default: requirements prefer React Native CLI
- Separate native iOS app: duplicates the customer and staff product
