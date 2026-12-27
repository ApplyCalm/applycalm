// The question before a quit that would lose the person's work (ARCHITECTURE §7, step 1).
import assert from "node:assert/strict";
import { test } from "node:test";
import { quitAsk } from "../../src/main/quit-ask.ts";

/** A quit whose question the test answers, and what was done, in order. */
function quitWith(needed: boolean) {
  const did: string[] = [];
  const state: { needed: boolean; box: PromiseWithResolvers<boolean>; saves?: Promise<void> } = {
    needed,
    box: Promise.withResolvers(),
  };
  const ask = quitAsk(() => did.push("leave"));
  ask.about({
    needed: () => state.needed,
    settled: () => state.saves,
    agreed: () => {
      did.push("ask");
      return state.box.promise;
    },
    failed: (error) => did.push(String(error)),
  });
  return { ask, state, did };
}
const settle = () => new Promise((resolve) => setImmediate(resolve));

void test("a quit with nothing to lose asks nothing", () => {
  const { ask, did } = quitWith(false);
  ask.quit();
  assert.deepEqual([did, ask.open()], [["leave"], false]);
  const early: string[] = [];
  quitAsk(() => early.push("leave")).quit();
  assert.deepEqual(early, ["leave"], "a quit as the app starts");
});

void test("a quit that loses work waits for the person's yes, and asks once", async () => {
  const { ask, state, did } = quitWith(true);
  ask.quit();
  ask.quit();
  assert.deepEqual([did, ask.open()], [["ask"], true]);
  state.box.resolve(true);
  await settle();
  assert.deepEqual([did, ask.open()], [["ask", "leave"], false]);
});

void test("a no keeps the app open, and the next quit asks again", async () => {
  const { ask, state, did } = quitWith(true);
  ask.quit();
  state.box.resolve(false);
  await settle();
  assert.deepEqual([did, ask.open()], [["ask"], false]);
  state.box = Promise.withResolvers();
  ask.quit();
  assert.deepEqual(did, ["ask", "ask"]);
});

void test("a signal that ends the app while the box is open leaves nothing for its answer", async () => {
  const { ask, state, did } = quitWith(true);
  ask.quit();
  ask.signalled();
  assert.deepEqual([did, ask.open()], [["ask", "leave"], false]);
  state.box.resolve(true);
  await settle();
  assert.deepEqual(did, ["ask", "leave"]);
});

void test("a close of the window asks before the window goes, unless something else kept it", () => {
  for (const [needed, defaultPrevented, asks] of [
    [true, false, true],
    [true, true, false],
    [false, false, false],
  ] as const) {
    const { ask, did } = quitWith(needed);
    let kept = false;
    ask.closing({ defaultPrevented, preventDefault: () => (kept = true) });
    assert.deepEqual([did, kept], asks ? [["ask"], true] : [[], false]);
  }
});

void test("after a yes the window closes without another question", async () => {
  const { ask, state, did } = quitWith(true);
  ask.quit();
  state.box.resolve(true);
  await settle();
  let kept = false;
  ask.closing({ defaultPrevented: false, preventDefault: () => (kept = true) });
  assert.deepEqual([did, kept], [["ask", "leave"], false]);
});

void test("a box that can't open keeps the app open and tells of its error", async () => {
  const { ask, state, did } = quitWith(true);
  ask.quit();
  state.box.reject(new Error("no box"));
  await settle();
  assert.deepEqual([did, ask.open()], [["ask", "Error: no box"], false]);
  ask.signalled();
  assert.equal(did.at(-1), "leave");
});

void test("a close of the window waits for a save, and a signal meanwhile leaves at once", async () => {
  const { ask, state, did } = quitWith(true);
  const saves = Promise.withResolvers<void>();
  state.saves = saves.promise;
  let kept = false;
  ask.closing({ defaultPrevented: false, preventDefault: () => (kept = true) });
  assert.deepEqual([did, kept, ask.open()], [[], true, true]);
  ask.signalled();
  saves.resolve();
  await settle();
  assert.deepEqual(did, ["leave"], "no box after the app left");
  // Windows ends the session, then closes the window, which nothing may hold.
  let held = false;
  ask.closing({ defaultPrevented: false, preventDefault: () => (held = true) });
  ask.signalled();
  assert.deepEqual([did, held], [["leave"], false]);
});
