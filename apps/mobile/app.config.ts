import type { ExpoConfig } from "expo/config";
import {
  AndroidConfig,
  withAndroidManifest,
  withGradleProperties,
  withMainActivity,
  withMainApplication,
} from "expo/config-plugins";
import { addressOf } from "@applycalm/server-contract/address";
import { ID } from "./src/app-id.ts";
import { LANGUAGES } from "./src/languages.ts";
import { SCHEME } from "@applycalm/core/phone-link/app-address";
import { leftOut } from "./src/left-out.ts";
import { PRIVATE_RANGES } from "@applycalm/core/phone-side/private-addresses";
import { withCheckedSockets, withoutOldTap, withoutPicture } from "./src/native-code.ts";
import { SYSTEM_WORDS } from "./src/native-text.ts";
import { RELEASED, SERVER } from "./src/notices/build.ts";
import { COLOURS } from "./src/theme/tokens.ts";
import { VERSION } from "./src/version.ts";
import { withMark } from "./src/widget-mark.ts";

/** Whether this build has the address of ApplyCalm's own server, without which Apple and
 * Google are asked nothing. */
const SERVED = addressOf(SERVER) !== undefined;

interface Build {
  readonly served: boolean;
  /** The path of the file that Google gave for the app, by which its service knows an Android app. */
  readonly google: string | undefined;
}

// The connection is encrypted inside a plain one (ARCHITECTURE §8), and only to private addresses.
// phone-side/private-addresses.ts in packages/core holds the app to them on both systems, as React
// Native's WebSocket goes past this rule of iOS. It holds for everything else the app could load.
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

/** Google hears of the app only once the person turns notifications on. */
function withQuietGoogle(config: ExpoConfig, { served, google }: Build): ExpoConfig {
  return withAndroidManifest(config, (mod) => {
    if (served && !google)
      throw new Error(
        "With the server's address, a build for Android needs Google's google-services.json too. Give its path as APPLYCALM_GOOGLE_SERVICES (docs/DEVELOPERS.md).",
      );
    const { addMetaDataItemToMainApplication: adds, getMainApplicationOrThrow: app } =
      AndroidConfig.Manifest;
    adds(app(mod.modResults), "firebase_messaging_auto_init_enabled", "false");
    return mod;
  });
}

/** The app's own Android code: what its sockets take, no picture of it in the switcher and no tap
 * from before. */
function withOwnCode(config: ExpoConfig): ExpoConfig {
  const checked = withMainApplication(config, (mod) => {
    mod.modResults.contents = withCheckedSockets(mod.modResults.contents);
    return mod;
  });
  return withMainActivity(checked, (mod) => {
    mod.modResults.contents = withoutPicture(withoutOldTap(mod.modResults.contents));
    return mod;
  });
}

const android = ({ served, google }: Build): NonNullable<ExpoConfig["android"]> => ({
  package: ID,
  // The keys open on this phone alone, so a copy of them elsewhere is worth nothing.
  allowBackup: false,
  blockedPermissions: leftOut(served),
  ...(served && google ? { googleServicesFile: google } : {}),
});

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
};

const plugins = ({ served }: Build): NonNullable<ExpoConfig["plugins"]> => [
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
      enableRemoteNotifications: served,
      // Android draws the icon in one colour, from what is not transparent.
      icon: "../../assets/brand/applycalm-notification.png",
      color: COLOURS.light.action,
    },
  ],
  // The lock screen's status is drawn by a part of the iPhone app with a name of its own.
  [
    "expo-widgets",
    {
      bundleIdentifier: `${ID}.widgets`,
      groupIdentifier: `group.${ID}`,
      enablePushNotifications: served,
    },
  ],
];

/** The app's config for `build`. */
export function configOf(build: Build): ExpoConfig {
  const whole = { ...config, android: android(build), plugins: plugins(build) };
  return withMark(withOwnCode(withQuietGoogle(withScannerAlone(whole), build)));
}

export default configOf({ served: SERVED, google: process.env["APPLYCALM_GOOGLE_SERVICES"] });
