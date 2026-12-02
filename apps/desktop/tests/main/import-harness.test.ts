import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { codexEnv, fakeTurns } from "../../src/main/import-harness.ts";

const CALLS = [{ name: "ac_profile_import_propose", arguments: { cvs: [], entries: [] } }];

function fileWith(text: string): string {
  const file = join(mkdtempSync(join(tmpdir(), "applycalm-fake-")), "fake.json");
  writeFileSync(file, text);
  return file;
}

void test("a person's build runs their Codex, whatever the variable says", async () => {
  const env = { APPLYCALM_FAKE_HARNESS: fileWith(JSON.stringify(CALLS)) };
  assert.equal(await fakeTurns(env, false), undefined);
});

void test("a test build without the variable runs Codex", async () => {
  assert.equal(await fakeTurns({}, true), undefined);
  assert.equal(await fakeTurns({ APPLYCALM_FAKE_HARNESS: "" }, true), undefined);
});

void test("a file of calls is the one turn every run makes", async () => {
  const env = { APPLYCALM_FAKE_HARNESS: fileWith(JSON.stringify(CALLS)) };
  assert.deepEqual(await fakeTurns(env, true), [{ calls: CALLS }]);
});

void test("a file of turns gives each turn its calls, and one may wait until it is stopped", async () => {
  const turns = [{ calls: CALLS }, { calls: [], waits: true }];
  const env = { APPLYCALM_FAKE_HARNESS: fileWith(JSON.stringify({ turns })) };
  assert.deepEqual(await fakeTurns(env, true), turns);
});

void test("a file that holds something else is an error, not a harness", async () => {
  const noName = { APPLYCALM_FAKE_HARNESS: fileWith('[{"arguments": {}}]') };
  await assert.rejects(fakeTurns(noName, true));
  const noTurn = { APPLYCALM_FAKE_HARNESS: fileWith('{"turns": []}') };
  await assert.rejects(fakeTurns(noTurn, true));
});

void test("Codex gets the app's whole environment, as T3 Code gives it", () => {
  assert.deepEqual(codexEnv({ PATH: "/usr/bin", HOME: "/home/rana", UNSET: undefined }), {
    PATH: "/usr/bin",
    HOME: "/home/rana",
  });
});
