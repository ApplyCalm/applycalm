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

const handed = (reason: "ready_to_submit"): FeedEvent => ({
  kind: "handoff",
  reason,
  message: "Read it, then submit.",
  at: at(8),
});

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
  const late: FeedEvent = { kind: "download", file: "terms.pdf", kept: true, at: at(9) };
  const after = { runs: [run([noCv, late], "failed")] };
  assert.deepEqual(shown(job("agent", noCv, after)), ["noCv", "needsYou"]);
  assert.deepEqual(shown(job("form", stopped)), ["form", "needsYou"]);
});

void test("an agent whose turn asked for nothing stopped too, unless the next one starts by itself", () => {
  const said: FeedEvent = { kind: "agent", text: "I opened the posting.", at: at(8) };
  const quiet = (more: Partial<JobView> = {}) => {
    const still = view([run([said])], { fillDue: false, askedNothing: true });
    return shown({ ...still, ...more });
  };
  assert.deepEqual(quiet(), ["stopped", "needsYou"]);
  assert.deepEqual(quiet({ turnDue: false }), [undefined, "inProgress"]);
  assert.deepEqual(quiet({ goingOn: true }), [undefined, "inProgress"]);
  assert.deepEqual(quiet({ waitsInLine: true }), [undefined, "inProgress"]);
  // The person went on by hand, or its posting closed.
  const { application } = view([]);
  assert.deepEqual(quiet({ application: { ...application, status: "applied" } }), [
    undefined,
    "applied",
  ]);
  const closed = { ...application, postingClosedAt: at(9) };
  assert.deepEqual(quiet({ application: closed }), [undefined, "inProgress"]);
});

void test("a form whose page closed asks to be filled again, or for its site first, by core's word", () => {
  const gone: Partial<JobView> = { formGone: true };
  const filled = handed("ready_to_submit");
  assert.deepEqual(shown(job("refill", filled, gone)), ["refill", "needsYou"]);
  assert.deepEqual(shown(job("siteAgain", filled, gone)), ["site", "needsYou"]);
  // One that may have been sent is looked into first.
  assert.deepEqual(shown(job("form", filled, gone)), ["form", "needsYou"]);
  // Without core's word the person chose a status since, which stands.
  const chosen = (status: "ready" | "inProgress") => {
    const still = job(undefined, filled, gone);
    return shown({ ...still, application: { ...still.application, status } });
  };
  assert.deepEqual(chosen("ready"), ["savedStatus", "ready"]);
  assert.deepEqual(chosen("inProgress"), [undefined, "inProgress"]);
});

void test("one whose CV was added since asks for another try, and still needs the person", () => {
  assert.deepEqual(shown(job("again", noCv)), ["tryAgain", "needsYou"]);
});

void test("one that only its saved status says needs the person says so on its row too", () => {
  const saved = (status: "needsYou" | "ready" | "inProgress", more: Partial<JobView> = {}) => {
    const still = job(undefined, { kind: "ended", reason: "byPerson", at: at(8) }, more);
    return shown({ ...still, application: { ...still.application, status } });
  };
  assert.deepEqual(saved("needsYou"), ["savedStatus", "needsYou"]);
  assert.deepEqual(saved("ready"), ["savedStatus", "ready"]);
  // The person stopped this one, or its next turn is about to work.
  assert.deepEqual(saved("inProgress"), [undefined, "inProgress"]);
  assert.deepEqual(saved("needsYou", { goingOn: true }), [undefined, "needsYou"]);
  const closed = job(undefined, stopped);
  const application = {
    ...closed.application,
    status: "needsYou",
    postingClosedAt: at(9),
  } as const;
  assert.deepEqual(shown({ ...closed, application }), [undefined, "needsYou"]);
});

void test("a run that ended by itself tells when it came to wait, so its row can be unread", () => {
  assert.deepEqual(jobSummary(job("failed", stopped), "").askedAt, new Date(at(40)));
  assert.equal(jobSummary(job(undefined, stopped), "").askedAt, undefined);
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

void test("one that was ready needs the person once a later turn stopped, as its step says", () => {
  const ready = job("failed", stopped);
  const application = { ...ready.application, status: "ready" as const };
  assert.deepEqual(shown({ ...ready, application }), ["stopped", "needsYou"]);
});

const helper = (state: "asking" | "working"): JobView["helpers"][number] => ({
  id: 21,
  run: 1,
  startedAt: at(10),
  workedFrom: at(10),
  endedAt: null,
  task: "Check the gaps.",
  agent: null,
  asker: "person",
  state,
  why: null,
  result: null,
});

void test("a helper that waits for a yes needs the person, also while the agent works on", () => {
  const working = { ...view([run([], "working")], { helpers: [helper("asking")], working: true }) };
  assert.deepEqual(shown(working), ["helper", "needsYou"]);
});

void test("a helper that works alone is work under way on its application", () => {
  const alone = view([run([], "ended")], { helpers: [helper("working")] });
  assert.equal(jobSummary(alone, "").helped, true);
  assert.equal("helped" in jobSummary(view([run([], "ended")]), ""), false);
});
