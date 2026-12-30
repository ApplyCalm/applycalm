// What the browser's toolbar says and offers of who drives, for the application that is open.
import assert from "node:assert/strict";
import { test } from "node:test";
import { controlOnShow, onThisPage } from "../../../src/renderer/workspace/browser-control.ts";

const fill = { application: "2", turnId: 22 };
const seen = { failed: false, placed: true, handBack: undefined };

void test("a fill of another application gives the open one no Take control", () => {
  const mine = controlOnShow(fill, { ...seen, application: "2" });
  assert.deepEqual(mine, { agent: true, reads: false, asks: false, busy: true, control: fill });
  for (const application of ["1", undefined]) {
    const other = controlOnShow(fill, { ...seen, application });
    assert.deepEqual(other, {
      agent: false,
      reads: false,
      asks: false,
      busy: true,
      control: undefined,
    });
  }
});

void test("the last fill known during an outage is offered to its own application alone", () => {
  const outage = { ...seen, failed: true };
  const mine = controlOnShow(fill, { ...outage, application: "2" });
  assert.deepEqual(mine, { agent: null, reads: false, asks: false, busy: true, control: fill });
  assert.equal(controlOnShow(fill, { ...outage, application: "1" }).control, undefined);
  assert.equal(
    controlOnShow(undefined, { ...outage, application: "1", handBack: "1" }).control,
    undefined,
  );
});

void test("a pane with no page shows no driver and no Take control, and still hands back", () => {
  const empty = { ...seen, placed: false, application: "2" };
  assert.deepEqual(controlOnShow(fill, empty), {
    agent: null,
    reads: false,
    asks: false,
    busy: true,
    control: undefined,
  });
  assert.equal(controlOnShow("reading", empty).agent, null);
  const due = controlOnShow("idle", { ...empty, handBack: "2" });
  assert.deepEqual([due.agent, due.control], [null, { handBack: "2" }]);
});

void test("the person drives a page while no agent does", () => {
  const { agent, busy } = controlOnShow("idle", { ...seen, application: "1" });
  assert.deepEqual([agent, busy], [false, false]);
  assert.equal(controlOnShow("reading", { ...seen, application: "1" }).reads, true);
});

void test("agents at work in tabs of their own leave a page the person has free to save", () => {
  const pane = { ...seen, application: "1" };
  assert.equal(controlOnShow(onThisPage("person", false), pane).busy, false);
  // The open application's own turn is still ending.
  assert.equal(controlOnShow(onThisPage("person", true), pane).busy, true);
  for (const activity of ["reading", "waiting", fill] as const)
    assert.equal(onThisPage(activity, false), activity);
});

void test("the agent asks where its own application is open, and nobody asks once a read failed", () => {
  const waits = { ...fill, waits: true } as const;
  assert.equal(controlOnShow(waits, { ...seen, application: "2" }).asks, true);
  assert.equal(controlOnShow(waits, { ...seen, application: "1" }).asks, false);
  assert.equal(controlOnShow(waits, { ...seen, failed: true, application: "2" }).asks, false);
  const { agent, reads, asks } = controlOnShow("waiting", { ...seen, application: "1" });
  assert.deepEqual([agent, reads, asks], [true, true, true]);
});
