import assert from "node:assert/strict";
import { test } from "node:test";
import { packagesFor } from "../../scripts/start-installer.ts";

const NAMES = [
  "ApplyCalm-1.0.0-linux-amd64.deb",
  "ApplyCalm-1.0.0-linux-x86_64.AppImage",
  "ApplyCalm-1.0.0-mac-arm64.dmg",
  "ApplyCalm-1.0.0-mac-arm64.zip",
  "ApplyCalm-1.0.0-mac-x64.dmg",
  "ApplyCalm-1.0.0-mac-x64.zip",
  "ApplyCalm-1.0.0-windows-x64.exe",
];

void test("each kind of computer starts every package made for it", () => {
  assert.deepEqual(packagesFor({ platform: "darwin", arch: "x64" }, NAMES), [NAMES[4], NAMES[5]]);
  assert.deepEqual(packagesFor({ platform: "darwin", arch: "arm64" }, NAMES), [NAMES[2], NAMES[3]]);
  assert.deepEqual(packagesFor({ platform: "win32", arch: "x64" }, NAMES), [NAMES[6]]);
  assert.deepEqual(packagesFor({ platform: "linux", arch: "x64" }, NAMES), [NAMES[0], NAMES[1]]);
});

void test("a missing package fails the check", () => {
  assert.throws(
    () => packagesFor({ platform: "linux", arch: "x64" }, NAMES.slice(1)),
    /ending in \.deb/,
  );
});
