# iOS IPA export and signing

Windows cannot compile iOS, sign an app, or export an IPA. This runbook is for a later Mac session. No IPA has been produced in this repository.

Read [architecture/ios-handoff.md](architecture/ios-handoff.md) first.

## Current project values

| Setting | Value in the repo |
|---|---|
| Display name | Retail Shop |
| Bundle identifier | `com.retailshop.management` |
| URL scheme | `retailshop` |
| New Architecture | Enabled |
| App Transport Security | Arbitrary loads off; local networking allowed for development |

Confirm the bundle identifier before App Store submission. Do not invent an Apple team id in the repo.

## Before archive

1. Install Xcode, CocoaPods, Node 22, and repo npm dependencies
2. Set `apps/mobile/src/config.ts` `API_BASE_URL` to the real HTTPS API origin. Do not ship `localhost`
3. `cd apps/mobile/ios && pod install`
4. Open `RetailShop.xcworkspace`, not the `.xcodeproj`
5. Select the Apple Developer team in Signing & Capabilities
6. Confirm camera and local-network usage strings are still present

`Podfile.lock` and `RetailShop.xcworkspace` appear after the first successful Mac `pod install`. Commit those files after that Mac session if they are not already in the repo.

Push libraries, `GoogleService-Info.plist`, and an APNs key stay out until a push provider is approved.

## Device and simulator smoke test

On the Mac, after the API URL is reachable from the device:

- Debug run on a simulator
- Debug run on a physical iPhone if available
- Login, shop directory, QR or `retailshop://shop/<slug>`, cart, and order tracking

A physical iPhone cannot use the Windows PC `localhost`.

## Archive and export

```bash
cd apps/mobile
npm install
cd ios
pod install
xcodebuild -workspace RetailShop.xcworkspace \
  -scheme RetailShop \
  -configuration Release \
  -archivePath build/RetailShop.xcarchive \
  archive
```

Export needs `ExportOptions.plist` with the real team id and method (`app-store`, `ad-hoc`, or `development`). That file is not in the repo because the Apple team is not confirmed.

```bash
xcodebuild -exportArchive \
  -archivePath build/RetailShop.xcarchive \
  -exportPath build/ipa \
  -exportOptionsPlist ExportOptions.plist
```

Do not commit `*.ipa`, `*.xcarchive`, `.p12`, `.mobileprovision`, or AuthKey `.p8` files.

## Signing notes

- Development signing is enough for a cable-connected iPhone
- App Store or Ad Hoc export needs a distribution certificate and matching profile
- The App ID must match `com.retailshop.management` unless the identifier is deliberately changed in Xcode and the Apple developer account together
- Production API traffic must be HTTPS. `NSAllowsArbitraryLoads` is already false

## What this runbook does not claim

- No IPA was exported on Windows
- No Apple team, certificate, or App Store listing has been created
- Live APNs is not configured
