import { deepEqual, equal, ok, rejects } from "node:assert/strict";
import { test } from "node:test";
import type { ExpoConfig } from "expo/config";
import type { AndroidConfig, ExportedConfig, ModProps } from "expo/config-plugins";

// A shell that builds the app names these, and the tests are of a build that was given none.
delete process.env["EXPO_PUBLIC_APPLYCALM_SERVER"];
delete process.env["EXPO_PUBLIC_APPLYCALM_PUSH"];
delete process.env["APPLYCALM_GOOGLE_SERVICES"];
const { configOf, default: config } = await import("../app.config.ts");
const { SERVER } = await import("../src/notices/build.ts");

/** What Google's part asks Android for, to show a notification and to be woken for one. */
const FOR_GOOGLE = [
  "android.permission.POST_NOTIFICATIONS",
  "android.permission.WAKE_LOCK",
  "com.google.android.c2dm.permission.RECEIVE",
];
/** What each native part is given, by its name. */
const optionsOf = ({ plugins = [] }: ExpoConfig) =>
  new Map(plugins.map(([name, options]) => [name, options]));
const plain = config.ios?.infoPlist?.["NSAppTransportSecurity"];

void test("iOS allows a plain connection to private addresses only", () => {
  deepEqual(plain, {
    NSAllowsArbitraryLoads: false,
    NSAllowsLocalNetworking: false,
    NSExceptionDomains: {
      "10.0.0.0/8": { NSExceptionAllowsInsecureHTTPLoads: true },
      "172.16.0.0/12": { NSExceptionAllowsInsecureHTTPLoads: true },
      "192.168.0.0/16": { NSExceptionAllowsInsecureHTTPLoads: true },
      "127.0.0.0/8": { NSExceptionAllowsInsecureHTTPLoads: true },
      "100.64.0.0/10": { NSExceptionAllowsInsecureHTTPLoads: true },
      "fd7a:115c:a1e0::/48": { NSExceptionAllowsInsecureHTTPLoads: true },
    },
  });
});

void test("the camera is the only thing of the phone the app may ask for", () => {
  equal(config.android?.permissions, undefined);
  equal(config.android?.allowBackup, false);
  const asked = Object.keys(config.ios?.infoPlist ?? {}).filter((key) => /Usage/.test(key));
  deepEqual(asked, ["NSCameraUsageDescription", "NSLocalNetworkUsageDescription"]);
});

const request = (modName: string): ModProps => ({
  projectRoot: "/made/up",
  platformProjectRoot: "/made/up/android",
  modName,
  platform: "android",
  introspect: false,
});

const { mods }: ExportedConfig = config;
const emptyManifest = (): AndroidConfig.Manifest.AndroidManifest => ({
  manifest: {
    $: { "xmlns:android": "http://schemas.android.com/apk/res/android" },
    application: [
      { $: { "android:name": ".MainApplication" }, service: [{ $: { "android:name": ".Own" } }] },
    ],
    queries: [],
  },
});

void test("without a server address the config disables push notifications", () => {
  equal(SERVER, "");
  const given = optionsOf(config);
  const { enableRemoteNotifications, mode } = Object(given.get("expo-notifications"));
  deepEqual([enableRemoteNotifications, mode], [false, "development"]);
  equal(config.android?.googleServicesFile, undefined);
  for (const permission of FOR_GOOGLE) ok(config.android?.blockedPermissions?.includes(permission));
  // Nor for the address of the lock screen's status.
  deepEqual(given.get("expo-widgets"), {
    bundleIdentifier: "com.applycalm.mobile.widgets",
    groupIdentifier: "group.com.applycalm.mobile",
    enablePushNotifications: false,
  });
  equal(config.ios?.infoPlist?.["UIBackgroundModes"], undefined);
});

void test("with a server address the config enables push for notifications and the lock screen", () => {
  const given = optionsOf(configOf({ served: true, google: undefined }));
  equal(Object(given.get("expo-notifications")).enableRemoteNotifications, true);
  equal(Object(given.get("expo-widgets")).enablePushNotifications, true);
});

void test("only a configured Android build includes Google services and notification permissions", async () => {
  const google = "/made/up/google-services.json";
  const { android } = configOf({ served: true, google });
  equal(android?.googleServicesFile, google);
  for (const permission of FOR_GOOGLE)
    equal(android?.blockedPermissions?.includes(permission), false);
  equal(configOf({ served: false, google }).android?.googleServicesFile, undefined);
  // Nothing would ever reach an app that was built without the file.
  for (const none of [undefined, ""]) {
    const without: ExportedConfig = configOf({ served: true, google: none });
    const run = { ...without, modRequest: request("manifest"), modRawConfig: without };
    await rejects(
      async () => without.mods?.android?.manifest?.({ ...run, modResults: emptyManifest() }),
      /APPLYCALM_GOOGLE_SERVICES/u,
    );
  }
});

void test("a prebuild over the last one names each Android entry once", async () => {
  let manifest = emptyManifest();
  let properties: AndroidConfig.Properties.PropertiesItem[] = [
    { type: "property", key: "own", value: "1" },
  ];
  for (const modName of ["manifest", "manifest", "gradleProperties", "gradleProperties"]) {
    const run = { ...config, modRequest: request(modName), modRawConfig: config };
    if (modName === "manifest") {
      const next = await mods?.android?.manifest?.({ ...run, modResults: manifest });
      manifest = next?.modResults ?? manifest;
    } else {
      const next = await mods?.android?.gradleProperties?.({ ...run, modResults: properties });
      properties = next?.modResults ?? properties;
    }
  }
  const { $: names, application = [] } = manifest.manifest;
  equal(names["xmlns:tools"], "http://schemas.android.com/tools");
  const uploads = "com.google.android.datatransport.runtime.backends.TransportBackendDiscovery";
  // Without this Google would give the app an address as it starts for the first time.
  deepEqual(application[0]?.["meta-data"], [
    { $: { "android:name": "firebase_messaging_auto_init_enabled", "android:value": "false" } },
  ]);
  deepEqual(application[0]?.service, [
    { $: { "android:name": ".Own" } },
    { $: { "android:name": uploads, "tools:node": "remove" } },
  ]);
  deepEqual(properties, [
    { type: "property", key: "own", value: "1" },
    { type: "property", key: "expo.camera.document-scanner-enabled", value: "false" },
  ]);
});
