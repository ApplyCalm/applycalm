import assert from "node:assert/strict";
import { test } from "node:test";
import { Arch, Platform } from "electron-builder";
import { buildTarget, verifyZip } from "../../scripts/build-target.ts";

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
