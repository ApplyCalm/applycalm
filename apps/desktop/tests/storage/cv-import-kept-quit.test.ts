// What a quit does to the CV import the main process keeps (ARCHITECTURE §7, step 1): it knows what
// would be lost, and waits for a Save under way before it asks.
import assert from "node:assert/strict";
import { test } from "node:test";
import { listEntries } from "@applycalm/core/profile";
import { quitAsk } from "../../src/main/quit-ask.ts";
import { LIMIT, SAVE, finds, importOn, reviewIn, working } from "./kept-import.ts";

void test("a quit loses a run at work", LIMIT, async () => {
  const { harness, atWork } = working();
  const at = importOn(harness);
  assert.equal(at.kept.loses(), undefined);
  await at.add();
  assert.equal(at.kept.loses(), undefined);
  const finding = at.kept.find();
  await atWork;
  assert.equal(at.kept.loses(), "reading");
  await at.kept.quit();
  assert.deepEqual(await finding, { kind: "cancelled" });
  assert.equal(at.kept.loses(), undefined);
});

void test("a quit loses a review not saved", LIMIT, async () => {
  const { kept, add, workspace } = importOn(finds);
  await add();
  await kept.find();
  reviewIn(await kept.open(null));
  assert.equal(kept.loses(), "review");
  await kept.quit();
  assert.deepEqual(await workspace(listEntries), []);
});

/** A review whose Save is held before it writes, and the quit the person presses meanwhile. */
async function quitWhileSaving(input: typeof SAVE) {
  const { kept, add, hold, workspace } = importOn(finds);
  await kept.open(7);
  await add();
  await kept.find();
  const { id: review } = reviewIn(await kept.open(7));
  kept.keep({ review, field: "cv-0-name", value: "Help desk" });
  const writes = Promise.withResolvers<void>();
  hold.until = writes.promise;
  const did: string[] = [];
  const box = Promise.withResolvers<boolean>();
  const quit = quitAsk(() => did.push("leave"));
  quit.about({
    needed: () => kept.loses() !== undefined,
    settled: kept.settled,
    agreed: () => {
      did.push("ask");
      return box.promise;
    },
    failed: (error) => did.push(String(error)),
  });
  const saving = kept.save(input);
  quit.quit();
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(did, [], "the quit waits for the Save");
  writes.resolve();
  const saved = await saving;
  await kept.settled();
  await new Promise((resolve) => setImmediate(resolve));
  return { kept, quit, did, box, saved, workspace };
}

void test("a quit waits for a Save, and asks when it fails", LIMIT, async () => {
  const { kept, quit, did, box, saved } = await quitWhileSaving({ ...SAVE, keep: ["elsewhere"] });
  assert.deepEqual([saved.kind, did], ["refused", ["ask"]]);
  box.resolve(false);
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual([did, quit.open()], [["ask"], false]);
  const { saveFailed, values } = reviewIn(await kept.open(null));
  assert.deepEqual([saveFailed, values], [true, { "cv-0-name": "Help desk" }]);
});

void test(
  "a quit waits for a Save, and leaves without a question once it is saved",
  LIMIT,
  async () => {
    const { did, saved, workspace } = await quitWhileSaving(SAVE);
    assert.deepEqual([saved.kind, did], ["saved", ["leave"]]);
    assert.equal((await workspace(listEntries)).length, 1);
  },
);

void test("a signal, which asks nothing, still waits for a Save under way", LIMIT, async () => {
  const { kept, add, hold, workspace } = importOn(finds);
  await kept.open(7);
  await add();
  await kept.find();
  const writes = Promise.withResolvers<void>();
  hold.until = writes.promise;
  const steps: string[] = [];
  const saving = kept.save(SAVE).then(({ kind }) => steps.push(kind));
  const quitting = kept.quit().then(() => steps.push("quit"));
  writes.resolve();
  await Promise.all([saving, quitting]);
  assert.deepEqual(steps, ["saved", "quit"]);
  assert.equal((await workspace(listEntries)).length, 1);
});
