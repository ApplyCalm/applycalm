// Chromium deletes the browser's encrypted sign-ins in a build that does not encrypt them.
import assert from "node:assert/strict";
import { existsSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { ENCRYPTED_MARK, keepSignIns, SignInsEncrypted } from "../../src/main/kept-sign-ins.ts";
import { tempFolder } from "../temp-folder.ts";

const freshFolder = () => tempFolder("sign-ins");
const SIGNED = { platform: "darwin", encrypts: true } as const;
const UNSIGNED = { platform: "darwin", encrypts: false } as const;

void test("an unsigned Mac build refuses the folder a signed one used, each time it opens", () => {
  const folder = freshFolder();
  keepSignIns(folder, UNSIGNED);
  assert.deepEqual(readdirSync(folder), []);
  keepSignIns(folder, SIGNED);
  keepSignIns(folder, SIGNED);
  for (const again of [1, 2])
    assert.throws(() => keepSignIns(folder, UNSIGNED), SignInsEncrypted, String(again));
  // The signed build goes on as before.
  assert.doesNotThrow(() => keepSignIns(folder, SIGNED));
});

void test("a test build on Windows refuses the folder of the installed app", () => {
  const folder = freshFolder();
  keepSignIns(folder, { platform: "win32", encrypts: true });
  const forTests = { platform: "win32", encrypts: false } as const;
  assert.throws(() => keepSignIns(folder, forTests), SignInsEncrypted);
  assert.doesNotThrow(() => keepSignIns(freshFolder(), forTests));
});

void test("a signed build that cannot note its use stops before it encrypts anything", () => {
  const file = join(freshFolder(), "a-file");
  writeFileSync(file, "");
  assert.throws(() => keepSignIns(join(file, "data"), SIGNED));
});

void test("a folder moved to Linux still opens, as its sign-ins cannot be read there anyway", () => {
  const folder = freshFolder();
  keepSignIns(folder, SIGNED);
  assert.doesNotThrow(() => keepSignIns(folder, { platform: "linux", encrypts: false }));
  assert.ok(existsSync(join(folder, ENCRYPTED_MARK)));
});
