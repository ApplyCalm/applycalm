// A wait of the made-up collector ends when nothing more can come, so a test that fails still
// closes its app.
import assert from "node:assert/strict";
import { getEventListeners } from "node:events";
import { test } from "node:test";
import { setImmediate } from "node:timers/promises";
import { startCollector } from "./collector.ts";

const never = () => false;
const listeners = (signal: AbortSignal) => getEventListeners(signal, "abort").length;

/** What became of `wait` by now. */
const stateOf = (wait: Promise<void>): Promise<string> =>
  Promise.race([wait.then(() => "came", String), setImmediate("waiting")]);

void test("a wait fails as the collector closes, and so does one after that", async () => {
  const { until, close } = await startCollector();
  const { signal } = new AbortController();
  const wait = until(never, signal);
  const other = until(never);
  const closing = close();
  assert.equal(await stateOf(wait), "Error: The collector closed.");
  assert.equal(await stateOf(other), "Error: The collector closed.");
  assert.equal(listeners(signal), 0);
  await closing;
  assert.equal(await stateOf(until(() => true, signal)), "Error: The collector closed.");
  assert.equal(listeners(signal), 0);
});

void test("a wait fails as its test is called off, and so does one after that", async (t) => {
  const { until, close } = await startCollector();
  t.after(close);
  const run = new AbortController();
  const wait = until(never, run.signal);
  assert.equal(await stateOf(until(never)), "waiting");
  run.abort();
  assert.equal(await stateOf(wait), "Error: The wait was called off.");
  assert.equal(listeners(run.signal), 0);
  assert.equal(await stateOf(until(never, run.signal)), "Error: The wait was called off.");
  assert.equal(listeners(run.signal), 0);
});

void test("a wait whose request came leaves nothing behind", async (t) => {
  const { address, until, close } = await startCollector();
  t.after(close);
  const { signal } = new AbortController();
  const wait = until((received) => received.length === 1, signal);
  assert.equal(listeners(signal), 1);
  await fetch(address, { method: "POST", body: "{}" });
  await wait;
  assert.equal(listeners(signal), 0);
  await until(() => true, signal);
  assert.equal(listeners(signal), 0);
});
