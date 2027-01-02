import assert from "node:assert/strict";
import { test } from "node:test";
import { findTempFolderFaults } from "../temp-folders.ts";

const PATH = "apps/desktop/tests/main/store.test.ts";
const messagesOf = (...lines: string[]) =>
  findTempFolderFaults([{ path: PATH, text: lines.join("\n") }]).map(({ message }) => message);

void test("a folder made in the temp folder that no line removes is a fault, named by its line", () => {
  const fault = "makes a folder in the temp folder, and no line removes one.";
  for (const made of [
    'const data = mkdtempSync(join(tmpdir(), "store-"));',
    'const data = await mkdtemp(join(tmpdir(), "store-"));',
    'const file = join(mkdtempSync(\n  join(tmpdir(), "store-"),\n), "a.json");',
  ])
    assert.deepEqual(messagesOf("// Made-up data only.", made), [`Line 2 ${fault}`], made);
  // Words about a removal remove nothing, and neither does another call that ends in rm.
  assert.deepEqual(
    messagesOf('const data = mkdtempSync(join(tmpdir(), "a-"));', "// rmSync(data)", "confirm();"),
    [`Line 1 ${fault}`],
  );
});

void test("one that is removed, one from the shared helper and one inside another folder pass", () => {
  const made = 'const data = mkdtempSync(join(tmpdir(), "store-"));';
  assert.deepEqual(messagesOf(made, "after(() => rmSync(data, { recursive: true }));"), []);
  assert.deepEqual(messagesOf(made, "after(() => rm(data, { recursive: true }));"), []);
  assert.deepEqual(messagesOf(made, "after(() => removeTreeSync(data));"), []);
  assert.deepEqual(messagesOf('const data = tempFolder("store");'), []);
  assert.deepEqual(messagesOf('const data = mkdtempSync(join(runs, "store-"));'), []);
});
