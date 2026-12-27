# iOS application and Mac handoff

Development is currently on Windows. iOS cannot be compiled, signed, or exported on Windows. The mobile app must still be created and maintained as a first-class iOS target so a later Mac session can install pods and produce an IPA without redesign.

This document is mandatory reading before Phase 10, Phase 16, Phase 17, and any mobile scaffolding.

## Goal

When product work is finished, the Mac steps should be:

1. Install Xcode, CocoaPods, Node LTS, and project npm dependencies
2. `cd apps/mobile/ios && pod install`
3. Open the `.xcworkspace` in Xcode
4. Configure signing with the Apple Developer team
5. Archive and export an IPA

No iOS project rewrite should be required at that point.

## Platform rule

- One React Native CLI app in `apps/mobile`
- Native projects for **both** Android and iOS are generated and kept in the repository
- Shared TypeScript screens, navigation, API client, and business rules
- Platform files only where Apple or Google require them: `ios/`, `android/`, push setup, permissions, deep links
- Do not use Expo as the default
- Do not ship an Android-only React Native project

Windows may generate and edit the `ios/` tree. Windows must not be treated as proof that iOS builds.

## What must exist in the repo before Mac handoff

```text
apps/mobile/
  package.json
  app.json
  index.js
  ios/
    Podfile
    Podfile.lock          # commit after the first successful Mac pod install
    <AppName>/
      Info.plist
      PrivacyInfo.xcprivacy
      <AppName>.entitlements
      Images.xcassets
    <AppName>.xcodeproj
    <AppName>.xcworkspace # created by pod install; commit if the RN template does
  android/
```

Also commit:

- iOS permission usage strings
- URL scheme / associated domain placeholders
- App icons and launch assets sized for iOS
- `.env` **examples** only; never Apple certificates, provisioning profiles, or API keys

Do not commit:

- `ios/Pods/`
- `*.ipa`, `*.xcarchive`
- `.p12`, `.mobileprovision`, AuthKey `.p8` files
- personal Apple ID credentials

## iOS project configuration

These values are placeholders until the product name and Apple team are confirmed. They must be set in the native project, not only in JavaScript.

| Setting | Planned value |
|---|---|
| Display name | Retail Shop |
| Bundle identifier | `com.retailshop.management` (confirm before App Store) |
| Minimum iOS | Version required by the chosen React Native release; do not go below that |
| JS engine | Hermes |
| New Architecture | Follow the React Native version default at scaffold time; document the choice |
| Devices | iPhone first; iPad uses the same screens with a tablet max width and safe areas from Phase 18 |
| Orientation | Portrait for customer flows unless a staff screen needs otherwise |

`Podfile` requirements:

- Use the React Native template Podfile for the scaffolded version
- `platform :ios` matches the React Native minimum
- `use_frameworks!` only if a later native dependency requires it
- After adding any native module on Windows, the Mac handoff must run `pod install` again

## Permissions and Info.plist

Add usage descriptions before the related feature ships. Empty or missing strings cause App Store rejection and runtime crashes.

| Capability | When | Info.plist key |
|---|---|---|
| Camera | QR shop open, later proof of delivery | `NSCameraUsageDescription` |
| Photo library | Product or attachment images if staff mobile uploads | `NSPhotoLibraryUsageDescription` |
| Notifications | Phase 17 push | Push entitlement + user permission prompt |
| Local network | Development API on LAN | `NSLocalNetworkUsageDescription` if the app talks to a local IP |
| Face ID | Only if biometric unlock is approved later | `NSFaceIDUsageDescription` |

Do not request location unless a later approved delivery feature needs it.

## Deep links and shop QR

Customers open a shop from a URL or QR code. iOS must support:

- Custom URL scheme, for example `retailshop://shop/<slug>`
- Universal Links later, when a production domain exists
- Cold start and warm start both land on the same shop catalogue

Configure the scheme in `Info.plist` and React Navigation linking. Android intent filters must use the same path shape.

## Networking during development

- Debug builds may call the development API
- Document the API base URL in mobile env config
- iOS App Transport Security must allow the development setup deliberately; production must use HTTPS
- Do not hard-code a Windows `localhost` assumption; a physical iPhone cannot reach the PC through `localhost`

## Push notifications (Phase 17)

iOS push needs Apple configuration even if the cross-platform provider is FCM:

- Apple Push Notification service entitlement
- Background mode `remote-notification` if required by the chosen library
- `GoogleService-Info.plist` if FCM is approved
- APNs key stored only on the server or CI, never in the app repo

Phase 17 added the `aps-environment` entitlement placeholder and `remote-notification` background mode. Push libraries and `GoogleService-Info.plist` stay out until a provider is approved. The APNs key must never be stored in the app repo.

## Signing and IPA export

An IPA requires:

- Mac with Xcode
- Apple Developer account
- App ID matching the bundle identifier
- Development signing for device testing
- Distribution certificate and App Store or Ad Hoc profile for IPA export

Recommended archive flow on Mac:

```bash
cd apps/mobile
npm install
cd ios
pod install
cd ..
npx react-native run-ios --mode Release
```

For a distributable IPA, use Xcode Organizer or:

```bash
xcodebuild -workspace ios/RetailShop.xcworkspace \
  -scheme RetailShop \
  -configuration Release \
  -archivePath build/RetailShop.xcarchive \
  archive

xcodebuild -exportArchive \
  -archivePath build/RetailShop.xcarchive \
  -exportPath build/ipa \
  -exportOptionsPlist ios/ExportOptions.plist
```

`ExportOptions.plist` is added when the Apple team and export method (`app-store`, `ad-hoc`, or `development`) are known. Do not invent a team id.

## Windows development rules

While working on Windows:

- Keep `apps/mobile/ios` generated and updated with the React Native version
- Prefer libraries that support both Android and iOS
- Reject Android-only native modules unless an iOS equivalent is added in the same change
- After native dependency changes, note that Mac `pod install` is required. React Navigation, screens, gesture handler, and safe-area libraries need that step before an iOS build
- Test JS logic on Windows; treat iOS runtime verification as a Mac task
- Record any unverified iOS behavior in the phase report

## Mac handoff checklist

- [ ] macOS version supported by the installed Xcode
- [ ] Xcode and command line tools installed
- [ ] CocoaPods installed
- [ ] Node LTS and npm installed
- [ ] `npm install` at repo root
- [ ] `pod install` in `apps/mobile/ios`
- [ ] Open `.xcworkspace`, not `.xcodeproj`
- [ ] Signing team selected
- [ ] Debug run on simulator
- [ ] Debug run on a physical iPhone if available
- [ ] Release archive succeeds
- [ ] IPA export succeeds
- [ ] Camera/QR, deep link, login, cart, and order tracking smoke-tested on iOS

## Phase mapping

| Phase | iOS obligation |
|---|---|
| 2 | Pin Node LTS; do not scaffold mobile yet unless approved |
| 10 | Scaffold React Native CLI with `android/` **and** `ios/`; iOS config, permissions, deep links, shared JS |
| 16 | Staff mobile uses the same iOS target |
| 17 | APNs/FCM iOS push wiring |
| 18 | iOS layout, safe areas, accessibility |
| 19 | iOS smoke tests on Mac |
| 20 | IPA/export runbook and signing notes in [../ios-release.md](../ios-release.md). No IPA is produced on Windows |

## Acceptance for mobile phases

A mobile phase is not complete if:

- only the Android project exists
- an iOS-incompatible native dependency was added
- required Info.plist permission strings are missing
- the phase report claims an IPA was produced on Windows
