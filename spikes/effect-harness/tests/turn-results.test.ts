import assert from "node:assert/strict";
import { test } from "node:test";
import { turnChecks } from "../turn-results.ts";

const tool = { stopReason: "end_turn", toolLog: [{ tool: "ac_ping", text: "hello" }] };
const pause = { stillWaitingAfterHold: true, stopReason: "end_turn", receivedAnswer: true };
const cancel = { stopReason: "cancelled", toolServerSawInterrupt: true };
const afterCancel = { stopReason: "end_turn", toolRan: true };
const steps = { tool, pause, cancel, afterCancel };
const passes = (sample: Parameters<typeof turnChecks>[0]) =>
  Object.values(turnChecks(sample)).every(Boolean);

await test("the first ping must reach the tool with hello, even if the later ping ran", () => {
  assert.equal(passes(steps), true);
  for (const toolLog of [
    [],
    [{ tool: "ac_ping", text: "after-cancel" }],
    [{ tool: "other", text: "hello" }],
  ]) {
    assert.equal(passes({ ...steps, tool: { ...tool, toolLog } }), false);
  }
});

await test("a held call ending normally still needs the answer at the model", () => {
  assert.equal(passes({ ...steps, pause: { ...pause, receivedAnswer: false } }), false);
});

await test("the ping after cancellation must run and finish normally", () => {
  for (const stopReason of ["max_tokens", "cancelled"]) {
    assert.equal(passes({ ...steps, afterCancel: { ...afterCancel, stopReason } }), false);
  }
  assert.equal(passes({ ...steps, afterCancel: { ...afterCancel, toolRan: false } }), false);
});

await test("a complete reply still needs a hold, a cancellation and an interruption", () => {
  assert.equal(passes({ ...steps, pause: { ...pause, stillWaitingAfterHold: false } }), false);
  assert.equal(passes({ ...steps, cancel: { ...cancel, stopReason: "end_turn" } }), false);
  assert.equal(passes({ ...steps, cancel: { ...cancel, toolServerSawInterrupt: false } }), false);
  assert.equal(passes({}), false);
});
