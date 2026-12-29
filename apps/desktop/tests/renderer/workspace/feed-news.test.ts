import assert from "node:assert/strict";
import { test } from "node:test";
import type { FeedItem } from "../../../src/renderer/preview/model.ts";
import { type Heard, newsOf } from "../../../src/renderer/workspace/feed-news.ts";

const at = (minute: number) => new Date(Date.UTC(2026, 11, 1, 9, minute));
type Steps = Extract<FeedItem, { kind: "run" }>["steps"];
const step = (minute: number): Steps[number] => ({ at: at(minute), step: "filledContact" });
const run = (minute: number, live: boolean, steps: Steps = []): FeedItem => ({
  kind: "run",
  at: at(minute),
  seconds: 5,
  steps,
  ...(live ? { live } : {}),
});
const words = (minute: number, text: string): FeedItem => ({
  kind: "agent",
  at: at(minute),
  text: { en: text, ar: text },
});
const question = (minute: number, sentAt?: Date): FeedItem => ({
  kind: "question",
  at: at(minute),
  question: "When could you start?",
  draft: "",
  saved: false,
  ...(sentAt === undefined ? {} : { sentAt }),
});

/** The news of each feed after the one before it. */
function readings(...feeds: readonly (readonly FeedItem[])[]) {
  let heard: Heard | undefined;
  return feeds.map((feed) => {
    const read = newsOf(heard, feed);
    heard = read.heard;
    return read.news;
  });
}
const QUIET = {
  started: false,
  stops: false,
  done: false,
  entries: [],
  step: undefined,
  lastStep: undefined,
};

void test("opening an application says nothing of what already happened in it", () => {
  const feed = [run(1, true, [step(1)]), words(2, "Hello")];
  assert.deepEqual(readings(feed, feed), [undefined, QUIET]);
});

void test("a run is news when it begins and when it ends, and each step once", () => {
  const first = step(1);
  const second = step(2);
  const [, began, went, , ended] = readings(
    [],
    [run(1, true, [first])],
    [run(1, true, [first, second])],
    [run(1, true, [first, second])],
    [run(1, false, [first, second])],
  );
  assert.equal(began?.started, true);
  assert.equal(began?.step, first);
  assert.deepEqual(went, { ...QUIET, step: second });
  assert.deepEqual(ended, { ...QUIET, done: true });
});

void test("a step that arrives with the end of its run is told once, before the end", () => {
  const [first, last] = [step(1), step(2)];
  const over = run(1, false, [first, last]);
  const [, , ended, after] = readings([], [run(1, true, [first])], [over], [over]);
  assert.deepEqual(ended, { ...QUIET, done: true, lastStep: last });
  assert.deepEqual(after, QUIET);
  // The next run may begin by then, and its own step is news too.
  const own = step(4);
  const [, , both] = readings([], [run(1, true, [first])], [over, run(3, true, [own])]);
  assert.equal(both?.lastStep, last);
  assert.equal(both?.step, own);
});

void test("a run that worked without a file of the person's is still said to be done", () => {
  const missing: FeedItem = { kind: "missingFile", at: at(1), file: "letter.pdf" };
  const [, began, ended] = readings([], [run(1, true), missing], [run(1, false), missing]);
  assert.deepEqual(began?.entries, [run(1, true), missing]);
  assert.deepEqual(ended, { ...QUIET, done: true });
});

void test("a form the person sent while a run worked does not hide the run's end", () => {
  const sent: readonly FeedItem[] = [
    { kind: "maybeSent", at: at(2), site: "jobs.example" },
    { kind: "applied", at: at(3), site: "jobs.example" },
  ];
  const [, , ended] = readings([], [run(1, true), ...sent], [run(1, false), ...sent]);
  assert.deepEqual(ended, { ...QUIET, done: true });
});

void test("a run that ends on a question says the question alone", () => {
  const asked = question(2);
  const [, , ended] = readings([], [run(1, true)], [run(1, false), asked]);
  assert.deepEqual(ended, { ...QUIET, entries: [asked] });
  // The same question answered is no news, and the run after it ends as any other.
  const answered = question(2, at(3));
  const [, again, done] = readings(
    [run(1, false), asked],
    [run(1, false), answered, run(4, true)],
    [run(1, false), answered, run(4, false), words(5, "Filled.")],
  );
  assert.equal(again?.started, true);
  assert.equal(done?.done, true);
  assert.equal(done?.entries.length, 1);
});

void test("a site card whose posting closed says nothing for the run that ended on it", () => {
  const site: FeedItem = { kind: "site", at: at(2), address: "jobs.example/apply" };
  const [, , waits] = readings([], [run(1, true)], [run(1, false), site]);
  assert.equal(waits?.done, false);
  const [, , ended] = readings([], [run(1, true)], [run(1, false), { ...site, closed: true }]);
  assert.equal(ended?.done, true);
});

void test("a run whose end a failed refresh hides is not said to be done", () => {
  const lost: FeedItem = { kind: "run", at: at(1), seconds: null, steps: [] };
  assert.deepEqual(readings([run(1, true)], [lost])[1], QUIET);
});

void test("a stopping run a failed refresh hides for a moment says Stopping once", () => {
  const stopping: FeedItem = {
    kind: "run",
    at: at(1),
    seconds: 5,
    steps: [],
    live: true,
    stopping: true,
  };
  const lost: FeedItem = { kind: "run", at: at(1), seconds: null, steps: [] };
  const next: FeedItem = { ...stopping, at: at(2) };
  const said = readings([run(1, true)], [stopping], [lost], [stopping], [run(1, false), next]);
  assert.deepEqual(
    said.map((news) => news?.stops),
    [undefined, true, false, false, true],
  );
});

type HelperItem = Extract<FeedItem, { kind: "helper" }>;
const helper = (minute: number, state: HelperItem["state"]): HelperItem => ({
  kind: "helper",
  at: at(minute),
  id: minute,
  task: "Check the gaps.",
  state,
  seconds: 5,
});

void test("a helper is news when it starts and once when it ends, and never when it was over before", () => {
  const live = run(1, true);
  const [first, second] = [helper(2, "working"), helper(3, "working")];
  const over = helper(2, "byPerson");
  const news = readings(
    [live, helper(1, "finished")],
    [live, helper(1, "finished"), first, second],
    [live, helper(1, "finished"), over, second],
    [live, helper(1, "finished"), over, second],
  );
  assert.deepEqual(
    news.map((read) => read?.entries),
    [undefined, [first, second], [over], []],
  );
});

void test("a helper that waits for a yes is news once, and again only when it is over", () => {
  const live = run(1, true);
  const [asking, over] = [helper(2, "asking"), helper(2, "failed")];
  const news = readings([live], [live, asking], [live, helper(2, "working")], [live, over]);
  assert.deepEqual(
    news.map((read) => read?.entries),
    [undefined, [asking], [], [over]],
  );
  // One that fails as it starts is never seen at work.
  const [, , failed] = readings([live], [live, asking], [live, over]);
  assert.deepEqual(failed?.entries, [over]);
});

void test("a helper's end leaves the end of its run to be told", () => {
  const [, ended] = readings(
    [run(1, true), helper(2, "working")],
    [run(1, false), helper(2, "turnEnded")],
  );
  assert.equal(ended?.done, true);
});

void test("a request that waits says the run ended on it, and one that is over does not", () => {
  const asked = { kind: "approval", at: at(2), number: 1, asks: "command" } as const;
  const ask = { kind: "command", command: "pwd", access: [] } as const;
  const waiting = { ...asked, waiting: { run: 1, number: 1, ask } };
  const [, onIt] = readings([run(1, true)], [run(1, false), waiting]);
  assert.deepEqual(onIt, { ...QUIET, entries: [waiting] });
  const [, over] = readings(
    [run(1, true), waiting],
    [run(1, false), { ...asked, answer: "allowed" }],
  );
  assert.deepEqual(over, { ...QUIET, done: true });
});

const look = (looks: number): FeedItem => ({
  kind: "lookedAt",
  at: at(2),
  read: [],
  found: [],
  gone: [],
  asksSteps: false,
  looks,
});

void test("each look at the person's other applications is news, though they share a line", () => {
  const live = run(1, true);
  const news = readings([live], [live, look(1)], [live, look(1)], [live, look(2)]);
  assert.deepEqual(
    news.map((read) => read?.entries),
    [undefined, [look(1)], [], [look(2)]],
  );
});

void test("a problem the agent tells of is news once, and the end of its run is still told", () => {
  const met: FeedItem = { kind: "toolProblem", at: at(2), tool: "other", problem: "failed" };
  const [, first, over] = readings([run(1, true)], [run(1, true), met], [run(1, false), met]);
  assert.deepEqual(first?.entries, [met]);
  assert.deepEqual(over, { ...QUIET, done: true });
});
