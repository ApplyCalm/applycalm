import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { test } from "node:test";
import { Arch, Platform } from "electron-builder";
import { buildTarget, pinnedElectron } from "../../scripts/build-target.ts";

void test("the Mac installers are a disk image and a zip for both kinds of processor", () => {
  const mac = buildTarget(["--mac"]);
  assert.deepEqual(mac.targets, Platform.MAC.createTarget(["dmg", "zip"], Arch.arm64, Arch.x64));
  assert.equal(mac.output, "pack-mac");
  assert.equal(mac.forTests, false);
});

void test("Windows gets one installer, and Linux an AppImage and a deb", () => {
  const windows = buildTarget(["--win"]);
  assert.deepEqual(windows.targets, Platform.WINDOWS.createTarget("nsis", Arch.x64));
  assert.equal(windows.output, "pack-win");
  const linux = buildTarget(["--linux"]);
  assert.deepEqual(linux.targets, Platform.LINUX.createTarget(["AppImage", "deb"], Arch.x64));
  assert.equal(linux.output, "pack-linux");
});

void test("test builds and regular builds are for this computer and have separate folders", () => {
  const regular = buildTarget([]);
  const tests = buildTarget(["--clean", "--test"]);
  assert.deepEqual(regular.targets, Platform.current().createTarget("dir"));
  assert.equal(regular.output, "pack");
  assert.equal(regular.installer, undefined);
  assert.equal(tests.output, "pack-test");
  assert.equal(tests.forTests, true);
  // Each build empties its stage as it starts, so two at once would pack a mix of both.
  const stages = [
    regular,
    tests,
    ...["--mac", "--win", "--linux"].map((name) => buildTarget([name])),
  ];
  assert.equal(new Set(stages.map(({ stage }) => stage)).size, 5);
});

void test("the tests that start the main process themselves take it from the test build", () => {
  const folder = join(import.meta.dirname, "..", "e2e");
  const named = readdirSync(folder)
    .filter((name) => name.endsWith(".ts"))
    .flatMap((name) => [
      ...readFileSync(join(folder, name), "utf8").matchAll(/dist\/(app[^/"]*)\/main\.js/g),
    ])
    .map(([, stage]) => stage);
  assert.deepEqual([...new Set(named)], [buildTarget(["--test"]).stage]);
});

void test("an installer never holds the test code, and a build makes one system's installers", () => {
  assert.throws(() => buildTarget(["--test", "--mac"]), /test/i);
  assert.throws(() => buildTarget(["--mac", "--win"]), /one/i);
});

void test("a name the build does not know stops it", () => {
  assert.throws(() => buildTarget(["--macos"]), /--macos/);
});

const SUMS = {
  "electron-v1.2.3-darwin-x64.zip": "ab",
  "electron-v1.2.3-win32-x64.zip": "cd",
};

void test("electron-builder checks each download against the pinned package's own list", async () => {
  const cache = mkdtempSync(join(tmpdir(), "applycalm-electron-"));
  try {
    const build = () => pinnedElectron(relative(process.cwd(), cache), "1.2.3", SUMS);
    // Two builds at once write the same list, and neither reads half of it.
    const configs = await Promise.all([build(), build()]);
    for (const config of configs) assert.deepEqual(config, { electronDownload: { cache } });
    assert.deepEqual(readdirSync(cache), ["SHASUMS256.txt-1.2.3"]);
    assert.equal(
      readFileSync(join(cache, "SHASUMS256.txt-1.2.3"), "utf8"),
      "ab *electron-v1.2.3-darwin-x64.zip\ncd *electron-v1.2.3-win32-x64.zip\n",
    );
  } finally {
    rmSync(cache, { recursive: true, force: true });
  }
});

void test("a list with no checksum stops the build before it downloads", async () => {
  await assert.rejects(pinnedElectron("unused", "1.2.3", {}), /checksum/i);
});
