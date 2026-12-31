import type { ExpoConfig } from "expo/config";
import {
  withAndroidManifest,
  withGradleProperties,
  withMainActivity,
  withMainApplication,
} from "expo/config-plugins";
import { addressOf } from "@applycalm/server-contract/client";
import { LANGUAGES } from "./src/languages.ts";
import { SCHEME } from "@applycalm/core/phone-link/app-address";
import { PRIVATE_RANGES } from "./src/link/private-addresses.ts";
import { withCheckedSockets, withoutPicture } from "./src/native-code.ts";
import { SYSTEM_WORDS } from "./src/native-text.ts";
import { RELEASED, SERVER } from "./src/notices/build.ts";
import { VERSION } from "./src/version.ts";

const ID = "com.applycalm.mobile";
/** Whether this build has the address of ApplyCalm's own server, without which Apple is asked nothing. */
const SERVED = addressOf(SERVER) !== undefined;

// The connection is encrypted inside a plain one (ARCHITECTURE §8), and only to private addresses.
// link/private-addresses.ts holds the app to them on both systems, as React Native's WebSocket goes
// past this rule of iOS. The rule holds for everything else the app could load.
const PLAIN = Object.fromEntries(
  PRIVATE_RANGES.map((range) => [range, { NSExceptionAllowsInsecureHTTPLoads: true }]),
);

/** The part of Google's code scanner that finds where to send its device and usage reports. */
const UPLOADS = "com.google.android.datatransport.runtime.backends.TransportBackendDiscovery";

/**
 * Leaves out what expo-camera brings along on Android beside the scan: reports and a page scanner.
 * A prebuild with `--no-clean` starts from the last one's files, so each entry takes its own place.
 */
function withScannerAlone(config: ExpoConfig): ExpoConfig {
  const quiet = withAndroidManifest(config, (mod) => {
    const { manifest } = mod.modResults;
    manifest.$["xmlns:tools"] = "http://schemas.android.com/tools";
    for (const application of manifest.application ?? []) {
      const others = (application.service ?? []).filter(({ $ }) => $["android:name"] !== UPLOADS);
      application.service = [...others, { $: { "android:name": UPLOADS, "tools:node": "remove" } }];
    }
    return mod;
  });
  return withGradleProperties(quiet, (mod) => {
    const key = "expo.camera.document-scanner-enabled";
    const others = mod.modResults.filter((item) => item.type !== "property" || item.key !== key);
    mod.modResults = [...others, { type: "property", key, value: "false" }];
    return mod;
  });
}

/** The app's own Android code: what its sockets take, and no picture of it in the switcher. */
function withOwnCode(config: ExpoConfig): ExpoConfig {
  const checked = withMainApplication(config, (mod) => {
    mod.modResults.contents = withCheckedSockets(mod.modResults.contents);
    return mod;
  });
  return withMainActivity(checked, (mod) => {
    mod.modResults.contents = withoutPicture(mod.modResults.contents);
    return mod;
  });
}

const config: ExpoConfig = {
  name: "ApplyCalm",
  slug: "applycalm",
  version: VERSION,
  orientation: "portrait",
  userInterfaceStyle: "automatic",
  icon: "../../assets/brand/applycalm-icon.png",
  locales: Object.fromEntries(
    SYSTEM_WORDS.map(({ language, words }) => [language, { ios: words }]),
  ),
  ios: {
    bundleIdentifier: ID,
    supportsTablet: true,
    // What a tap on the lock screen opens the app with. Android has no such status.
    scheme: SCHEME,
    infoPlist: {
      ...SYSTEM_WORDS[0]?.words,
      CFBundleAllowMixedLocalizations: true,
      NSAppTransportSecurity: {
        NSAllowsArbitraryLoads: false,
        NSAllowsLocalNetworking: false,
        NSExceptionDomains: PLAIN,
      },
    },
  },
  android: {
    package: ID,
    // The keys open on this phone alone, so a copy of them elsewhere is worth nothing.
    allowBackup: false,
    blockedPermissions: [
      "android.permission.READ_EXTERNAL_STORAGE",
      "android.permission.SYSTEM_ALERT_WINDOW",
      "android.permission.VIBRATE",
      "android.permission.WRITE_EXTERNAL_STORAGE",
    ],
  },
  plugins: [
    ["expo-camera", { microphonePermission: false, recordAudioAndroid: false }],
    ["expo-secure-store", { faceIDPermission: false }],
    ["expo-localization", { supportedLocales: [...LANGUAGES] }],
    ["expo-build-properties", { android: { usesCleartextTraffic: true } }],
    // Without the address of ApplyCalm's own server the app asks Apple for no address of its own.
    // The package is named here in any case, as Expo sets it up by itself otherwise.
    [
      "expo-notifications",
      {
        mode: RELEASED ? "production" : "development",
        enableRemoteNotifications: SERVED,
      },
    ],
    // The lock screen's status is drawn by a part of the iPhone app with a name of its own.
    [
      "expo-widgets",
      {
        bundleIdentifier: `${ID}.widgets`,
        groupIdentifier: `group.${ID}`,
        enablePushNotifications: SERVED,
      },
    ],
  ],
};

export default withOwnCode(withScannerAlone(config));
