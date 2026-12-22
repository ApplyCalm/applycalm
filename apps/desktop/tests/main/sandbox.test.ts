import assert from "node:assert/strict";
import { test } from "node:test";
import { needSandbox, NoSandbox } from "../../src/main/sandbox.ts";

void test("Linux does not start with Chromium's sandbox switched off, as an AppImage's launcher does", () => {
  assert.throws(() => needSandbox({ platform: "linux", switchedOff: true }), NoSandbox);
  assert.doesNotThrow(() => needSandbox({ platform: "linux", switchedOff: false }));
});

void test("the other systems have no such launcher, and start", () => {
  for (const platform of ["darwin", "win32"] as const)
    assert.doesNotThrow(() => needSandbox({ platform, switchedOff: true }), platform);
});
