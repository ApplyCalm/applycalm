// The feed's lines for what the agent scheduled for later (ARCHITECTURE §3.6).
import assert from "node:assert/strict";
import { test } from "node:test";
import { applicationOf } from "../../../src/renderer/workspace/live-job.ts";
import type { FeedEvent } from "../../../src/shared/job.ts";
import { at, NOW, run, view, WORDS } from "./fill-view.ts";

const PLAN = { kind: "followUpPlan", days: 21, at: at(9) } as const;
const shown = (event: FeedEvent, status: "inProgress" | "applied") =>
  applicationOf(view([run([event])], { status }), WORDS, NOW).feed.filter(
    ({ kind }) => kind === "followUpPlan" || kind === "followTip",
  );

void test("a planned follow-up offers the usual day until the person sent the application or took it", () => {
  const line = { ...PLAN, at: new Date(at(9)) };
  assert.deepEqual(shown(PLAN, "inProgress"), [{ ...line, undo: "7" }]);
  assert.deepEqual(shown(PLAN, "applied"), [line]);
  assert.deepEqual(shown({ ...PLAN, usual: true }, "inProgress"), [{ ...line, usual: true }]);
});

void test("the word on following an employer names the application it is for", () => {
  assert.deepEqual(shown({ kind: "followTip", at: at(9) }, "inProgress"), [
    { kind: "followTip", at: new Date(at(9)), application: "7" },
  ]);
});
