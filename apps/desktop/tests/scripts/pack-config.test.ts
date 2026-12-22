import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";
import { buildTarget } from "../../scripts/build-target.ts";
import { packConfig } from "../../scripts/pack-config.ts";

const configOf = (...args: string[]) =>
  packConfig(buildTarget(args), {
    output: "/tmp/example",
    electronVersion: "1.2.3",
    distribution: { electronDist: "/tmp/electron" },
  });

void test("an app a person installs has its icon, its category and one archive", () => {
  const config = configOf("--mac");
  assert.equal(config.appId, "com.applycalm.desktop");
  assert.equal(config.asar, true);
  assert.equal(config.mac.category, "public.app-category.productivity");
  assert.ok(existsSync(config.mac.icon), `${config.mac.icon} is missing`);
});

void test("an unsigned Mac build picks no identity from the keychain of whoever builds it", () => {
  assert.equal(configOf("--mac").mac.identity, null);
  assert.equal(configOf().mac.identity, null);
});

void test("a test build keeps out of the Dock and has a bundle ID of its own", () => {
  const config = configOf("--test");
  assert.equal(config.appId, "com.applycalm.desktop.test");
  assert.equal(config.asar, false);
  assert.deepEqual(config.mac.extendInfo, { LSUIElement: true });
});

// An unsigned app's identity is its exact bytes, so after each update macOS would ask the person
// for their keychain password before the app could read its own cookie key.
void test("no unsigned Mac build keeps its cookies behind the keychain", () => {
  for (const args of [[], ["--mac"], ["--test"]]) {
    assert.equal(configOf(...args).electronFuses.enableCookieEncryption, false, args.join(" "));
  }
});

void test("every build refuses to run as plain Node or to open an inspector", () => {
  for (const args of [[], ["--mac"], ["--test"]]) {
    const fuses = configOf(...args).electronFuses;
    assert.equal(fuses.runAsNode, false);
    assert.equal(fuses.enableNodeOptionsEnvironmentVariable, false);
    assert.equal(fuses.enableNodeCliInspectArguments, false);
  }
});
