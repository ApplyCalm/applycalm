import { deepEqual, equal } from "node:assert/strict";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { test } from "node:test";
import config from "../app.config.ts";

const APP = resolve(import.meta.dirname, "..");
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

void test("every typeface file is where the build looks for it", () => {
  const files = JSON.stringify(config.plugins).match(/node_modules\/[^"]+\.ttf/g) ?? [];
  equal(new Set(files).size, 4);
  for (const file of files) equal(existsSync(resolve(APP, file)), true, file);
});
