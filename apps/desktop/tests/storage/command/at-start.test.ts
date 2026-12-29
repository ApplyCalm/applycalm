// When a start of the app takes the messages of the command line tool. Made-up data only.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { folderAtStart, goOnAtStart } from "../../../src/main/command/at-start.ts";
import { handoverKeeper } from "../../../src/main/command/handover.ts";
import { testFolder } from "../folder.ts";

const folder = testFolder("command-at-start");

/** A start on a data folder that holds `folders`, and what it did, in order. */
async function startOn(name: string, ...folders: readonly string[]) {
  const data = join(folder, name);
  for (const each of folders) mkdirSync(join(data, each), { recursive: true });
  const did: string[] = [];
  const messages = handoverKeeper();
  messages.serve(({ text }) => void did.push(text));
  const came = (text: string) =>
    messages.came({
      command: "send",
      application: "1",
      text,
      at: Date.now(),
      handed: randomUUID(),
    });
  came("before the workspace");
  await folderAtStart(data, () => undefined, messages);
  came("while it loads");
  // A start that fails here took none, so none is kept.
  assert.equal(did.length, 0);
  const goOnAfterRestart = async () => void did.push("goes on");
  goOnAtStart({ goOnAfterRestart }, [], assert.ifError, messages);
  came("once open");
  return did;
}

void test("a start takes the messages after the turns that go on by themselves", async () => {
  assert.deepEqual(await startOn("plain", "workspace"), [
    "goes on",
    "before the workspace",
    "while it loads",
    "once open",
  ]);
});

void test("a start that puts a restored backup in place takes only what comes once it is open", async () => {
  const restored = await startOn("restored", "workspace", "workspace-restoring-20261225-101500");
  assert.deepEqual(restored, ["goes on", "once open"]);
});
