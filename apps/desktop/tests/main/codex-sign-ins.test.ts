// The one Codex sign-in at a time, which Settings starts and cancels, and Remove ends in the account
// it removes before it deletes the account's home.
import assert from "node:assert/strict";
import { test } from "node:test";
import { codexSignIns } from "../../src/main/codex-sign-ins.ts";

// Made-up account ids (AGENTS.md, rule 8).
const WORK = "codex-11111111-1111-4111-8111-111111111111";
const SIDE = "codex-22222222-2222-4222-8222-222222222222";

/** A sign-in that waits for the person until its signal ends it, then notes that it ended. */
const waiting = (ended: string[], name: string) => (signal: AbortSignal) =>
  new Promise<string>((resolve) => {
    signal.addEventListener("abort", () => {
      ended.push(name);
      resolve("cancelled");
    });
  });

void test("Remove ends the sign-in to the account it removes, and waits for it to end", async () => {
  const signIns = codexSignIns();
  const ended: string[] = [];
  const side = signIns.run(SIDE, waiting(ended, "side"));
  await signIns.endFor(WORK);
  assert.deepEqual(ended, []);
  await signIns.endFor(SIDE);
  assert.deepEqual(ended, ["side"]);
  assert.equal(await side, "cancelled");
});

void test("a new sign-in ends the one before it, and Cancel ends the one running", async () => {
  const signIns = codexSignIns();
  const ended: string[] = [];
  const own = signIns.run(null, waiting(ended, "own"));
  const work = signIns.run(WORK, waiting(ended, "work"));
  assert.equal(await own, "cancelled");
  assert.deepEqual(ended, ["own"]);
  // The sign-in that ended first leaves the one after it to Remove.
  await signIns.endFor(WORK);
  assert.deepEqual(ended, ["own", "work"]);
  assert.equal(await work, "cancelled");
  const side = signIns.run(SIDE, waiting(ended, "side"));
  signIns.cancel();
  assert.equal(await side, "cancelled");
  assert.deepEqual(ended, ["own", "work", "side"]);
});
