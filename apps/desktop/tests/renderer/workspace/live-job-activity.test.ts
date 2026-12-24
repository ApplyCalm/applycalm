import assert from "node:assert/strict";
import { test } from "node:test";
import { applicationOf } from "../../../src/renderer/workspace/live-job.ts";
import { at, NOW, run, view, WORDS } from "./fill-view.ts";

void test("a stale feed keeps the steps but only shows durations for completed runs", () => {
  const completed = { ...run([]), endedAt: at(25) };
  const reading = run([{ kind: "step", step: "openedJob", at: at(31) }], "working", 2);
  const saved = view([completed, { ...reading, startedAt: at(30) }], {
    working: true,
    fillDue: false,
  });
  const shown = applicationOf(saved, WORDS, null);
  const lines = shown.feed.filter((item) => item.kind === "run");
  assert.deepEqual(
    lines.map((line) => line.seconds),
    [25, null],
  );
  assert.equal(lines[1]?.live, undefined);
  const [row] = lines[1]?.steps ?? [];
  assert.equal(row !== undefined && "step" in row ? row.step : undefined, "openedJob");
});

void test("the line of a run whose turn stops says so while it still works", () => {
  const saved = view([run([]), run([], "working", 2)], { working: true, fillDue: false });
  const stops = (activity: { stopping?: true }) =>
    applicationOf({ ...saved, ...activity }, WORDS, NOW).feed.flatMap((item) =>
      item.kind === "run" ? [item.stopping] : [],
    );
  assert.deepEqual(stops({}), [undefined, undefined]);
  assert.deepEqual(stops({ stopping: true }), [undefined, true]);
});
