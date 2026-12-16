import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { Arch, Platform } from "electron-builder";
import { buildTarget, verifyZip, windowsElectron } from "../../scripts/build-target.ts";

void test("the private alpha packs only Windows x64 and keeps both Mac builds", () => {
  const alpha = buildTarget(["--win-x64"]);
  assert.deepEqual(alpha.targets, Platform.WINDOWS.createTarget("zip", Arch.x64));
  assert.equal(alpha.output, "pack-win-x64");
  assert.equal(alpha.forTests, false);
  assert.throws(() => buildTarget(["--test", "--win-x64"]), /test/i);
});

void test("Mac test builds and regular builds still have separate folders", () => {
  const regular = buildTarget([]);
  const tests = buildTarget(["--clean", "--test"]);
  assert.deepEqual(regular.targets, Platform.MAC.createTarget("dir"));
  assert.equal(regular.output, "pack");
  assert.equal(tests.output, "pack-test");
  assert.equal(tests.forTests, true);
});

void test("an Electron archive must match its pinned digest before packaging", () => {
  const digest = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";
  verifyZip(Buffer.from("abc"), digest);
  assert.throws(() => verifyZip(Buffer.from("abd"), digest), /checksum/i);
});

void test("two builds can recover from the same partial Windows download", async () => {
  const cache = mkdtempSync(join(tmpdir(), "applycalm-electron-"));
  const checksum = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";
  const name = "electron-v1.2.3-win32-x64.zip";
  try {
    writeFileSync(join(cache, name), "ab");
    const builds = await Promise.all([
      windowsElectron(cache, "1.2.3", checksum),
      windowsElectron(cache, "1.2.3", checksum),
    ]);
    for (const config of builds) {
      assert.deepEqual(config, { electronDownload: { cache: join(cache, "win32-x64") } });
    }
    const sums = join(cache, "win32-x64", "SHASUMS256.txt-1.2.3");
    assert.equal(readFileSync(sums, "utf8"), `${checksum} *${name}\n`);
  } finally {
    rmSync(cache, { recursive: true, force: true });
  }
});
