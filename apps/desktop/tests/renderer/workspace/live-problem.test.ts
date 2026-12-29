// The feed's line for a problem the agent met with ApplyCalm's own tools (ARCHITECTURE §3.6).
import assert from "node:assert/strict";
import { test } from "node:test";
import { applicationOf } from "../../../src/renderer/workspace/live-job.ts";
import { at, NOW, run, view, WORDS } from "./fill-view.ts";

void test("a problem the agent tells of is a line of its own, with its two choices", () => {
  const problem = {
    kind: "toolProblem",
    tool: "ac_handoff",
    problem: "unclear",
    at: at(9),
  } as const;
  const { feed } = applicationOf(view([run([problem])]), WORDS, NOW);
  assert.deepEqual(
    feed.filter((item) => item.kind === "toolProblem"),
    [{ ...problem, at: new Date(at(9)) }],
  );
});
