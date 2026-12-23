// The computer's own key for its phones, in a real data folder.
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { backupDatabase } from "@applycalm/core/storage";
import { inspect } from "node:util";
import { computerKey, PHONE_KEY_FILE } from "../../src/main/phone-key.ts";
import { exportWorkspace } from "../../src/main/workspace-export.ts";
import { openWorkspace } from "../../src/main/workspace.ts";
import { testFolder } from "./folder.ts";

const root = testFolder("phone-key");
const newData = () => mkdtempSync(join(root, "data-"));

void test("the key is made once, for the person alone, and is the same at each start", async () => {
  const data = newData();
  const first = await computerKey(data);
  assert.deepEqual((await computerKey(data)).publicKey, first.publicKey);
  assert.deepEqual(readdirSync(data), [PHONE_KEY_FILE]);
  assert.ok(!inspect(first).includes(readFileSync(join(data, PHONE_KEY_FILE)).toString("hex")));
  if (process.platform !== "win32")
    assert.equal(statSync(join(data, PHONE_KEY_FILE)).mode & 0o777, 0o600);
  assert.notDeepEqual((await computerKey(newData())).publicKey, first.publicKey);
});

void test("a file that holds no key is said so, and no new key takes its place", async () => {
  const data = newData();
  writeFileSync(join(data, PHONE_KEY_FILE), "cut off");
  await assert.rejects(computerKey(data), /does not hold a key/);
  assert.equal(readFileSync(join(data, PHONE_KEY_FILE), "utf8"), "cut off");
});

void test("an exported workspace holds no key", async () => {
  const data = newData();
  await computerKey(data);
  const workspace = openWorkspace(join(data, "workspace"));
  const copy = await exportWorkspace(join(data, "workspace"), mkdtempSync(join(root, "place-")), {
    backupDb: (target) => workspace(backupDatabase(target)),
  });
  const key = readFileSync(join(data, PHONE_KEY_FILE));
  const files = readdirSync(copy, { recursive: true, withFileTypes: true }).filter((each) =>
    each.isFile(),
  );
  assert.ok(files.length > 0);
  for (const { parentPath, name } of files) {
    assert.notEqual(name, PHONE_KEY_FILE);
    assert.ok(!readFileSync(join(parentPath, name)).includes(key));
  }
});
