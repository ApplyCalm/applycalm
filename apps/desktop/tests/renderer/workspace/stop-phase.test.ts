// What a pressed Stop shows, after T3 Code's useStopPhase (ComposerPrimaryActions.tsx). A phase
// belongs to one run of one application, so a pressed Stop never follows the person to another.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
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

const working = seen(START, RUN, true);
const pending = pressed(working, true);

void test("a press on Stop is pending while the run still works", () => {
  assert.deepEqual(pending, { run: RUN, phase: "pending" });
  assert.equal(seen(pending, RUN, true), pending);
});

void test("a press when nothing works changes nothing", () => {
  const idle = seen(START, RUN, false);
  assert.equal(pressed(idle, false), idle);
});

void test("a pending Stop holds no phase once its run has ended", () => {
  assert.deepEqual(seen(pending, RUN, false), { run: RUN, phase: undefined });
});

void test("a pending Stop takes a press again after 10 seconds without an end", () => {
  assert.equal(PENDING_MS, 10_000);
  const late = waited(pending);
  assert.deepEqual(late, { run: RUN, phase: "timedOut" });
  assert.equal(seen(late, RUN, true), late);
  assert.deepEqual(pressed(late, true), pending);
  assert.deepEqual(seen(late, RUN, false), { run: RUN, phase: undefined });
});

void test("a newer run starts with no phase", () => {
  assert.deepEqual(seen(pending, NEXT, true), { run: NEXT, phase: undefined });
  assert.deepEqual(seen(pending, NEXT, false), { run: NEXT, phase: undefined });
});

void test("another application starts with no phase, whether it works or not", () => {
  assert.deepEqual(seen(pending, OTHER, true), { run: OTHER, phase: undefined });
  assert.deepEqual(seen(pending, OTHER, false), { run: OTHER, phase: undefined });
});

void test("an application that has not loaded holds no phase", () => {
  assert.deepEqual(seen(pending, undefined, false), { run: undefined, phase: undefined });
});

void test("a wait that ends after its phase has gone changes nothing", () => {
  const ended = seen(pending, RUN, false);
  assert.equal(waited(ended), ended);
  assert.equal(waited(working), working);
});

void test("a look that changes nothing gives the same state back", () => {
  assert.equal(seen(working, RUN, true), working);
  assert.equal(seen(seen(START, RUN, false), RUN, false).phase, undefined);
});

void test("a stop that failed gives the button back at once, for the run it was asked of", () => {
  assert.deepEqual(failed(pending, RUN), { run: RUN, phase: undefined });
  assert.equal(failed(pending, NEXT), pending);
  assert.equal(failed(working, RUN), working);
});
