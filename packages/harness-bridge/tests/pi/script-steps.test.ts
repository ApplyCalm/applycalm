// A script of Pi's that takes several steps at once (ARCHITECTURE §3.3, "What Pi asks").
import assert from "node:assert/strict";
import { test } from "node:test";
import { setImmediate } from "node:timers/promises";
import { YES } from "../../src/pi/own-extension.ts";
import { ScriptSteps } from "../../src/pi/script-steps.ts";

const NO = "The person did not allow this. Go on without it.";

/** The steps of scripts, and the cards that they bring up. */
function scripts() {
  const steps = new ScriptSteps();
  const gone = new AbortController();
  const shown: string[] = [];
  const open = new Map<string, { until: AbortSignal; says: (said: string) => void }>();
  /** A step of `script`, which the person judges by the card `call`. */
  const takes = (call: string, { script = "one", changes = false } = {}) =>
    steps.alone({ call, script, changes }, gone.signal, (until) => {
      shown.push(call);
      return new Promise((says) => {
        open.set(call, { until, says });
        until.addEventListener("abort", () => says(NO), { once: true });
      });
    });
  const card = (call: string) => open.get(call) ?? assert.fail(`No card for ${call}`);
  return { steps, gone, shown, takes, card };
}

void test("the steps of scripts ask one after another", async () => {
  const { shown, takes, card } = scripts();
  const all = [takes("a"), takes("b"), takes("c", { script: "other" })];
  await setImmediate();
  assert.deepEqual(shown, ["a"]);
  card("a").says(NO);
  assert.equal(await all[0], NO);
  await setImmediate();
  assert.deepEqual(shown, ["a", "b"]);
  card("b").says(YES);
  assert.equal(await all[1], YES);
  await setImmediate();
  assert.deepEqual(shown, ["a", "b", "c"]);
});

void test("a change of a file is over before the next card comes", async () => {
  const { steps, shown, takes, card } = scripts();
  const [change, next] = [takes("a", { changes: true }), takes("b")];
  await setImmediate();
  card("a").says(YES);
  assert.equal(await change, YES);
  await setImmediate();
  assert.deepEqual(shown, ["a"]);
  steps.ended("a");
  await setImmediate();
  assert.deepEqual(shown, ["a", "b"]);
  card("b").says(YES);
  assert.equal(await next, YES);
});

void test("the card of a script that ended goes, and the steps behind it ask nothing", async () => {
  const { steps, shown, takes, card } = scripts();
  const all = [takes("a"), takes("b"), takes("c", { script: "other" })];
  await setImmediate();
  steps.ended("one");
  assert.ok(card("a").until.aborted);
  assert.deepEqual([await all[0], await all[1]], [NO, NO]);
  assert.equal(await takes("late"), NO);
  await setImmediate();
  assert.deepEqual(shown, ["a", "c"]);
});

void test("the card of a tool that a script uses goes with the script", async () => {
  const { steps, takes, card } = scripts();
  const inside = takes("one/1/1", { script: "one/1" });
  await setImmediate();
  steps.ended("one");
  assert.ok(card("one/1/1").until.aborted);
  assert.equal(await inside, NO);
});

void test("the card of a step that Pi gave up goes, and a late yes holds nothing back", async () => {
  const { steps, shown, takes, card } = scripts();
  const [first, second] = [takes("one/1", { changes: true }), takes("one/2")];
  await setImmediate();
  steps.ended("one/1");
  assert.ok(card("one/1").until.aborted);
  assert.equal(await first, NO);
  steps.ended("one/2");
  assert.equal(await second, NO);
  const again = takes("one/2", { changes: true });
  await setImmediate();
  card("one/2").says(YES);
  assert.equal(await again, YES);
  assert.deepEqual(shown, ["one/1", "one/2", "one/2"]);
});

void test("a turn that ends lets no step wait", async () => {
  const { gone, shown, takes, card } = scripts();
  const [change, next] = [takes("a", { changes: true }), takes("b")];
  await setImmediate();
  card("a").says(YES);
  await change;
  gone.abort();
  assert.equal(await next, NO);
  assert.deepEqual(shown, ["a"]);
});

void test("a change of a file asks once nothing runs beside it, and holds back no other", async () => {
  const { steps, shown, takes, card } = scripts();
  const command = takes("one/1");
  await setImmediate();
  card("one/1").says(YES);
  assert.equal(await command, YES);
  const [change, next] = [takes("one/2", { changes: true }), takes("one/3")];
  await setImmediate();
  assert.deepEqual(shown, ["one/1", "one/3"]);
  card("one/3").says(NO);
  assert.equal(await next, NO);
  steps.ended("one/1");
  await setImmediate();
  assert.deepEqual(shown, ["one/1", "one/3", "one/2"]);
  card("one/2").says(YES);
  assert.equal(await change, YES);
});

void test("no step waits for a tool that takes steps of its own", async () => {
  const { shown, takes, card } = scripts();
  const tools = [takes("one/1"), takes("one/2")];
  for (const call of ["one/1", "one/2"]) {
    await setImmediate();
    card(call).says(YES);
  }
  await Promise.all(tools);
  const waits = takes("one/3", { changes: true });
  const inside = ["one/1", "one/2"].map((script) =>
    takes(`${script}/1`, { script, changes: script === "one/2" }),
  );
  for (const call of ["one/1/1", "one/3", "one/2/1"]) {
    await setImmediate();
    assert.equal(shown.at(-1), call);
    card(call).says(NO);
  }
  assert.deepEqual(await Promise.all([waits, ...inside]), [NO, NO, NO]);
});
