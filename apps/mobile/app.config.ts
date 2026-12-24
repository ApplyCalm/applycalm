import type { ExpoConfig } from "expo/config";
import {
  withAndroidManifest,
  withGradleProperties,
  withMainActivity,
  withMainApplication,
} from "expo/config-plugins";
import { LANGUAGES } from "./src/languages.ts";
import { PRIVATE_RANGES } from "./src/link/private-addresses.ts";
import { withCheckedSockets, withoutPicture } from "./src/native-code.ts";
import { SYSTEM_WORDS } from "./src/native-text.ts";
import { FACE, WEIGHT } from "./src/theme/tokens.ts";

const ID = "com.applycalm.mobile";
const LATIN = "node_modules/@expo-google-fonts/ibm-plex-sans";
const ARABIC = "node_modules/@expo-google-fonts/ibm-plex-sans-arabic";
/** The two faces, each in the weights the app uses. */
const FACES = [
  {
    fontFamily: FACE.en,
    files: {
      regular: `${LATIN}/400Regular/IBMPlexSans_400Regular.ttf`,
      medium: `${LATIN}/500Medium/IBMPlexSans_500Medium.ttf`,
    },
  },
  {
    fontFamily: FACE.ar,
    files: {
      regular: `${ARABIC}/400Regular/IBMPlexSansArabic_400Regular.ttf`,
      medium: `${ARABIC}/500Medium/IBMPlexSansArabic_500Medium.ttf`,
    },
  },
];
const FONTS = {
  ios: { fonts: FACES.flatMap(({ files }) => Object.values(files)) },
  android: {
    fonts: FACES.map(({ fontFamily, files }) => ({
      fontFamily,
      fontDefinitions: [
        { path: files.regular, weight: Number(WEIGHT.regular) },
        { path: files.medium, weight: Number(WEIGHT.medium) },
      ],
    })),
  },
};

// The connection is encrypted inside a plain one (ARCHITECTURE §8), and only to private addresses.
// link/private-addresses.ts holds the app to them on both systems, as React Native's WebSocket goes
// past this rule of iOS. The rule holds for everything else the app could load.
const PLAIN = Object.fromEntries(
  PRIVATE_RANGES.map((range) => [range, { NSExceptionAllowsInsecureHTTPLoads: true }]),
);

/** The part of Google's code scanner that finds where to send its device and usage reports. */
const UPLOADS = "com.google.android.datatransport.runtime.backends.TransportBackendDiscovery";

/** Leaves out what expo-camera brings along on Android beside the scan: reports and a page scanner. */
function withScannerAlone(config: ExpoConfig): ExpoConfig {
  const quiet = withAndroidManifest(config, (mod) => {
    const { manifest } = mod.modResults;
    manifest.$["xmlns:tools"] = "http://schemas.android.com/tools";
    for (const application of manifest.application ?? [])
      application.service = [
        ...(application.service ?? []),
        { $: { "android:name": UPLOADS, "tools:node": "remove" } },
      ];
    return mod;
  });
  return withGradleProperties(quiet, (mod) => {
    const key = "expo.camera.document-scanner-enabled";
    mod.modResults.push({ type: "property", key, value: "false" });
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
  version: "0.0.1",
  orientation: "portrait",
  userInterfaceStyle: "automatic",
  icon: "../../assets/brand/applycalm-icon.png",
  locales: Object.fromEntries(
    SYSTEM_WORDS.map(({ language, words }) => [language, { ios: words }]),
  ),
  ios: {
    bundleIdentifier: ID,
    supportsTablet: true,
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
    ["expo-font", FONTS],
  ],
};

export default withOwnCode(withScannerAlone(config));
