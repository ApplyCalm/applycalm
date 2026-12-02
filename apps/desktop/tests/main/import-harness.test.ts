import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { codexEnv, fakeCalls } from "../../src/main/import-harness.ts";

const CALLS = [{ name: "ac_profile_import_propose", arguments: { cvs: [], entries: [] } }];

function fileWith(text: string): string {
  const file = join(mkdtempSync(join(tmpdir(), "applycalm-fake-")), "fake.json");
  writeFileSync(file, text);
  return file;
}

void test("a person's build runs their Codex, whatever the variable says", async () => {
  const env = { APPLYCALM_FAKE_HARNESS: fileWith(JSON.stringify(CALLS)) };
  assert.equal(await fakeCalls(env, false), undefined);
});

void test("a test build without the variable runs Codex", async () => {
  assert.equal(await fakeCalls({}, true), undefined);
  assert.equal(await fakeCalls({ APPLYCALM_FAKE_HARNESS: "" }, true), undefined);
});

void test("a test build makes the calls the file names", async () => {
  const env = { APPLYCALM_FAKE_HARNESS: fileWith(JSON.stringify(CALLS)) };
  assert.deepEqual(await fakeCalls(env, true), CALLS);
});

void test("a file that holds something else is an error, not a harness", async () => {
  const env = { APPLYCALM_FAKE_HARNESS: fileWith('[{"arguments": {}}]') };
  await assert.rejects(fakeCalls(env, true));
});

void test("Codex gets the app's whole environment, as T3 Code gives it", () => {
  assert.deepEqual(codexEnv({ PATH: "/usr/bin", HOME: "/home/rana", UNSET: undefined }), {
    PATH: "/usr/bin",
    HOME: "/home/rana",
  });
});
