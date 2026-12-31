import { deepEqual, equal } from "node:assert/strict";
import { test } from "node:test";
import type { AndroidConfig, ExportedConfig, ModProps } from "expo/config-plugins";
import config from "../app.config.ts";
import { SERVER } from "../src/notices/build.ts";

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

void test("a build without the address of ApplyCalm's own server asks Apple for no notifications", () => {
  equal(SERVER, "");
  const [asks] = (config.plugins ?? []).filter((one) => one[0] === "expo-notifications");
  deepEqual(asks?.[1], { mode: "development", enableRemoteNotifications: false });
  equal(config.ios?.infoPlist?.["UIBackgroundModes"], undefined);
});

void test("a prebuild over the last one names each Android entry once", async () => {
  let manifest: AndroidConfig.Manifest.AndroidManifest = {
    manifest: {
      $: { "xmlns:android": "http://schemas.android.com/apk/res/android" },
      application: [
        { $: { "android:name": ".App" }, service: [{ $: { "android:name": ".Own" } }] },
      ],
      queries: [],
    },
  };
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
  deepEqual(application[0]?.service, [
    { $: { "android:name": ".Own" } },
    { $: { "android:name": uploads, "tools:node": "remove" } },
  ]);
  deepEqual(properties, [
    { type: "property", key: "own", value: "1" },
    { type: "property", key: "expo.camera.document-scanner-enabled", value: "false" },
  ]);
});
