// What a pressed Stop shows, after T3 Code's useStopPhase (ComposerPrimaryActions.tsx). A phase
// belongs to one run of one application, so a pressed Stop never follows the person to another.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  forceOf,
  LANDED_MS,
  PENDING_MS,
  pressed,
  failed,
  seen,
  START,
  waited,
} from "../../../src/renderer/workspace/stop-phase.ts";

const RUN = "kestrel/1";
const NEXT = "kestrel/2";
const OTHER = "tallbird/1";

const press = Symbol("press");
const byKey = { press, clicked: false };
const working = seen(START, RUN, true);
const pending = pressed(working, true, byKey);

void test("a press on Stop is pending while the run still works", () => {
  assert.deepEqual(pending, { run: RUN, phase: "pending", press });
  assert.equal(seen(pending, RUN, true), pending);
});

void test("a press when nothing works changes nothing", () => {
  const idle = seen(START, RUN, false);
  assert.equal(pressed(idle, false, byKey), idle);
});

void test("a pending Stop takes a press again after 10 seconds without an end", () => {
  assert.equal(PENDING_MS, 10_000);
  const late = waited(pending);
  assert.deepEqual(late, { run: RUN, phase: "timedOut", press });
  assert.equal(seen(late, RUN, true), late);
  assert.deepEqual(pressed(late, true, byKey), pending);
  assert.deepEqual(seen(late, RUN, false), { run: RUN, phase: undefined });
});

void test("a newer run starts with no phase", () => {
  assert.deepEqual(seen(pending, NEXT, true), { run: NEXT, phase: undefined });
  assert.deepEqual(seen(pending, NEXT, false), { run: NEXT, phase: undefined });
});

void test("a wait that ends after its phase has gone changes nothing", () => {
  const ended = seen(pending, RUN, false);
  assert.equal(waited(ended), ended);
  assert.equal(waited(working), working);
});

void test("a stop that failed gives the button back at once, for the run it was asked of", () => {
  assert.deepEqual(failed(pending, press), { run: RUN, phase: undefined });
  const next = pressed(seen(pending, NEXT, true), true, { press: Symbol("next"), clicked: false });
  assert.equal(failed(next, press), next);
  assert.equal(failed(working, press), working);
});

void test("a stop that fails after 10 seconds takes no later press on the same run back", () => {
  const again = { press: Symbol("again"), clicked: true };
  const second = pressed(waited(pending), true, again);
  assert.equal(failed(second, press), second);
  assert.equal(failed(second, again.press).phase, undefined);
});

const clicked = pressed(working, true, { press, clicked: true });

void test("a clicked stop that landed holds the box's foot for half a second, as T3 Code's does", () => {
  assert.equal(LANDED_MS, 500);
  const landed = seen(clicked, undefined, false);
  assert.deepEqual(landed, { run: undefined, phase: "landed" });
  assert.equal(seen(landed, undefined, false), landed);
  assert.deepEqual(waited(landed), { run: undefined, phase: undefined });
  assert.equal(seen(seen(waited(clicked), RUN, true), undefined, false).phase, "landed");
  // A run that starts takes the press at once, and so does another application's box.
  assert.equal(seen(landed, NEXT, true).phase, undefined);
  assert.equal(seen(landed, OTHER, false).phase, undefined);
});

void test("a stop pressed by key holds nothing once it landed, as no pointer waits there", () => {
  assert.equal(seen(pending, undefined, false).phase, undefined);
  assert.equal(seen(failed(clicked, press), undefined, false).phase, undefined);
});

void test("a clicked Stop still counts where Force stop took its place and the run then ended", () => {
  const offered = seen(clicked, forceOf(RUN), true);
  assert.equal(offered.phase, undefined);
  assert.equal(seen(offered, undefined, false).phase, "landed");
  assert.equal(seen(seen(pending, forceOf(RUN), true), undefined, false).phase, undefined);
  assert.equal(seen(seen(clicked, NEXT, true), undefined, false).phase, undefined);
});
