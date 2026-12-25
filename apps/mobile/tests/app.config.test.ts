import { deepEqual, equal } from "node:assert/strict";
import { test } from "node:test";
import config from "../app.config.ts";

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

void test("the app brings no typeface along, as it uses the phone's own", () => {
  equal(/\.ttf|\.otf|expo-font/.test(JSON.stringify(config.plugins)), false);
});
