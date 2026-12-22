// The line of a form the person sent: moved to Applied by itself with the way back, or a line that
// offers Mark as applied (PRD, Journey B step 9).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { FeedEvent, JobView } from "../../../src/shared/job.ts";
import { applicationOf } from "../../../src/renderer/workspace/live-job.ts";
import { at, NOW, run, view, WORDS } from "./fill-view.ts";

// Made-up data only (AGENTS.md, rule 8).
const SITE = "apply.workable.example";
const APPLIED = { kind: "applied", site: SITE, from: "ready", at: at(20) } as const;
const MAYBE = { kind: "maybeSent", site: SITE, at: at(20) } as const;

/** The feed's lines of `events`, each run's its own, while the application is in `status`. */
function linesIn(status: JobView["application"]["status"], ...events: FeedEvent[]) {
  const job = view(events.map((event) => run([event])));
  const moved = { ...job, application: { ...job.application, status } };
  return applicationOf(moved, WORDS, NOW).feed.filter(
    ({ kind }) => kind === "applied" || kind === "maybeSent",
  );
}

const line = { at: new Date(at(20)), site: SITE };

void test("an application that moved by itself offers the way back to the status it had", () => {
  assert.deepEqual(linesIn("applied", APPLIED), [{ kind: "applied", ...line, back: "ready" }]);
});

void test("the way back goes once the person moved it, and only the last move offers it", () => {
  assert.deepEqual(linesIn("interview", APPLIED), [{ kind: "applied", ...line }]);
  const again = { ...APPLIED, from: "in_progress", at: at(30) } as const;
  assert.deepEqual(linesIn("applied", APPLIED, again), [
    { kind: "applied", ...line },
    { kind: "applied", at: new Date(at(30)), site: SITE, back: "inProgress" },
  ]);
});

void test("a form that may have been the application asks only while it is at work", () => {
  assert.deepEqual(linesIn("ready", MAYBE), [{ kind: "maybeSent", ...line, asks: true }]);
  assert.deepEqual(linesIn("applied", MAYBE), [{ kind: "maybeSent", ...line }]);
});
