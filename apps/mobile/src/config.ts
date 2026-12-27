import { Platform } from "react-native";

// Development API over USB debugging:
//   adb reverse tcp:4000 tcp:4000
//   adb reverse tcp:8081 tcp:8081
// Then the phone or emulator reaches this PC at 127.0.0.1.
// iOS simulator on the same Mac as the API: http://localhost:4000
// A physical iPhone still needs this PC's LAN IP.
// Release builds must replace these development URLs with the real HTTPS API origin
// before a store or IPA submission. Do not ship localhost to customers.
export const API_BASE_URL =
  Platform.OS === "android" ? "http://127.0.0.1:4000" : "http://localhost:4000";
