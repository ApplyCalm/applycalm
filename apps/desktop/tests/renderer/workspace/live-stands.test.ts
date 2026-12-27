// What the page says of an application that stands still with no card to ask the person for it, by
// core's rule of what waits on them, which the phones are told by too. Made-up data only.
import assert from "node:assert/strict";
import { test } from "node:test";
import { jobSummary } from "../../../src/renderer/workspace/live-job.ts";
import type { FeedEvent, JobView } from "../../../src/shared/job.ts";
import { at, run, view } from "./fill-view.ts";

const stopped: FeedEvent = { kind: "ended", reason: "stopped", at: at(8) };
const noCv: FeedEvent = { kind: "noCv", at: at(8) };
const provider: FeedEvent = { kind: "provider", provider: "acme.example", at: at(8) };
const asks = { kind: "question", question: "Which city?", draft: "", saveable: true } as const;
const question: FeedEvent = { ...asks, number: 1, at: at(6) };

type Needs = NonNullable<JobView["needs"]>;
const job = (needs: Needs | undefined, last: FeedEvent, more: Partial<JobView> = {}): JobView => ({
  ...view([run([last], "failed")], { fillDue: false }),
  ...(needs === undefined ? {} : { needs }),
  ...more,
});
const shown = (of: JobView) => {
  const { waiting, status } = jobSummary(of, "New application");
  return [waiting, status];
};

void test("a stopped agent, a missing CV and a provider to confirm each need the person by name", () => {
  assert.deepEqual(shown(job("failed", stopped)), ["stopped", "needsYou"]);
  assert.deepEqual(shown(job("agent", noCv)), ["noCv", "needsYou"]);
  assert.deepEqual(shown(job("agent", provider)), ["provider", "needsYou"]);
  assert.deepEqual(shown(job("form", stopped)), ["form", "needsYou"]);
});

void test("an application core's rule says nothing of stays as it is", () => {
  assert.deepEqual(shown(job(undefined, stopped)), [undefined, "inProgress"]);
});

void test("nothing is asked while its next turn works, is about to or waits in the line", () => {
  const going: readonly Partial<JobView>[] = [
    { working: true },
    { goingOn: true },
    { waitsInLine: true },
  ];
  for (const more of going)
    assert.deepEqual(shown(job("failed", stopped, more)), [undefined, "inProgress"]);
});

void test("a card that waits says its own step first", () => {
  const asked = { ...job("failed", stopped), runs: [run([question, stopped], "failed")] };
  assert.equal(jobSummary(asked, "New application").waiting, "question");
});

void test("a form that is ready stays ready when a later turn stopped", () => {
  const ready = job("failed", stopped);
  const application = { ...ready.application, status: "ready" as const };
  assert.deepEqual(shown({ ...ready, application }), ["stopped", "ready"]);
});
