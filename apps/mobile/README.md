# Retail Shop mobile app

React Native CLI app for Android and iOS. Customers open a shop, browse, cart, and checkout. Owners and staff use the same app for dashboard, orders, stock, and delivery tasks. Screens follow server memberships and permissions.

## Requirements

- Node.js 22.13+ or 24.3+
- Android: JDK 17 and Android SDK at `E:\Android\Sdk`. Windows native builds also need CMake 3.31.6.
- iOS: Mac, Xcode, and CocoaPods. Windows cannot compile iOS or produce an IPA.

## API URL

Edit `src/config.ts` before running on a device.

- Android over USB debugging: `http://127.0.0.1:4000` after `adb reverse tcp:4000 tcp:4000` and `adb reverse tcp:8081 tcp:8081`
- Android emulator without reverse: `http://10.0.2.2:4000`
- iOS simulator on the same Mac as the API: `http://localhost:4000`
- Physical iPhone or Wi-Fi-only Android: `http://<development-PC-LAN-IP>:4000`

A physical iPhone cannot reach the development PC through `localhost`.

Release builds must replace these development URLs with the real HTTPS API origin. Do not ship localhost to customers. See [../../docs/ios-release.md](../../docs/ios-release.md).

## Run

From the repository root after `npm install`:

```bash
npm start --workspace=@retail/mobile
npm run android --workspace=@retail/mobile
```

On a Mac, after pods are installed:

```bash
cd apps/mobile/ios
pod install
cd ..
npm run ios
```

After login, customers browse active shops and tap one to open its catalogue. Scan shop QR, `/shop/<slug>`, and `retailshop://shop/<slug>` still open that shop. After adding navigation libraries, rebuild the Android app and, on a Mac, run `pod install` again.

A staff member signs in with the same account, then opens **Account** and **Open staff workspace**. **Shop as customer** returns to the shop directory.

See [docs/architecture/ios-handoff.md](../../docs/architecture/ios-handoff.md).
