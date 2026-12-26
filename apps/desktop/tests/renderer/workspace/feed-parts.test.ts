// When a run's fold stands open, as T3 Code folds a turn's work (MessagesTimeline.logic.ts,
// `deriveTurnFolds`): a finished run folds, a run the person stopped stays open until a newer
// one starts, and a fold the person opened stays open.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { HelperRow } from "../../../src/renderer/preview/helper-row.ts";
import type { FeedItem } from "../../../src/renderer/preview/model.ts";
import {
  asidesOf,
  foldOpen,
  foldsOf,
  foldStates,
  joinsOf,
  keysOf,
  ownEntries,
  type Press,
} from "../../../src/renderer/workspace/feed-parts.ts";

const at = new Date("2026-03-02T09:00:00Z");
const run: FeedItem = { kind: "run", at, seconds: 4, steps: [] };
const live: FeedItem = { ...run, live: true };
const ended = (
  reason: "byPerson" | "forced" | "sentForm" | "tookControl" | "stopped",
): FeedItem => ({
  kind: "ended",
  at,
  reason,
});
const wrote = (text: string): FeedItem => ({ kind: "person", at, text });
const said: FeedItem = { kind: "agent", at, text: { en: "Done", ar: "Done" } };

void test("a run the person stopped is known by the Stop that follows it, and the last run by no run after it", () => {
  const folds = foldsOf([wrote("Go"), run, ended("byPerson"), wrote("Go on"), live]);
  assert.deepEqual(
    [...folds],
    [
      [1, { live: false, stopped: true, latest: false }],
      [4, { live: true, stopped: false, latest: true }],
    ],
  );
});

void test("a run the person stopped by force is theirs as well", () => {
  assert.equal(foldsOf([run, ended("forced")]).get(0)?.stopped, true);
});

void test("a run Codex stopped by itself, or one that ended as the person took the tab or sent a held form, is not the person's Stop", () => {
  for (const reason of ["stopped", "tookControl", "sentForm"] as const)
    assert.deepEqual(
      [...foldsOf([run, ended(reason)])],
      [[0, { live: false, stopped: false, latest: true }]],
    );
});

void test("a Stop belongs to the run before it alone", () => {
  const folds = foldsOf([run, said, run, ended("byPerson")]);
  assert.equal(folds.get(0)?.stopped, false);
  assert.equal(folds.get(2)?.stopped, true);
});

void test("a run stands open while it works and folds when it ends", () => {
  assert.equal(foldOpen({ live: true, stopped: false, latest: true }, undefined), true);
  assert.equal(foldOpen({ live: false, stopped: false, latest: true }, undefined), false);
});

void test("a run the person stopped stays open until a newer run starts", () => {
  assert.equal(foldOpen({ live: false, stopped: true, latest: true }, undefined), true);
  assert.equal(foldOpen({ live: false, stopped: true, latest: false }, undefined), false);
});

void test("the person folds and reopens a live run, and then it ends folded", () => {
  const working = { live: true, stopped: false, latest: true };
  assert.equal(foldOpen(working, { live: true, open: false }), false);
  assert.equal(foldOpen(working, { live: true, open: true }), true);
  const done = { ...working, live: false };
  assert.equal(foldOpen(done, { live: true, open: true }), false);
});

void test("a finished fold the person opened stays open when a newer run starts, and one they closed stays closed", () => {
  const opened = { live: false, open: true };
  assert.equal(foldOpen({ live: false, stopped: false, latest: true }, opened), true);
  assert.equal(foldOpen({ live: false, stopped: false, latest: false }, opened), true);
  const closed = { live: false, open: false };
  assert.equal(foldOpen({ live: false, stopped: true, latest: true }, closed), false);
});

const helper = (state: HelperRow["state"]): FeedItem => ({
  kind: "helper",
  at,
  id: 3,
  state,
  seconds: 5,
});
const HELPERS = [
  helper("working"),
  helper("failed"),
  helper("finished"),
  helper("byPerson"),
  helper("turnEnded"),
  helper("appClosed"),
  helper("unknown"),
];
const stateOf = (items: readonly FeedItem[], presses: ReadonlyMap<string, Press> = new Map()) => {
  const { open, hidden } = foldStates(items, foldsOf(items), presses);
  return { open: [...open], hidden: [...hidden] };
};

void test("a folded run hides its helpers that are over, and keeps those at work or failed", () => {
  assert.deepEqual(stateOf([run, ...HELPERS, said]), { open: [], hidden: [3, 4, 5, 6, 7] });
});

void test("a folded run keeps a helper that waits for a yes, and each the person asked", () => {
  const asked = { ...helper("finished"), forPerson: true } as const;
  const items = [run, helper("asking"), asked, helper("declined"), said];
  assert.deepEqual(stateOf(items), { open: [], hidden: [3] });
});

void test("an open run shows every helper, and a fold hides no other run's", () => {
  const items = [run, helper("finished"), live, helper("finished"), said];
  assert.deepEqual(stateOf(items), { open: [2], hidden: [1] });
  const [first] = keysOf(items);
  const pressed = new Map([[first ?? "", { live: false, open: true }]]);
  assert.deepEqual(stateOf(items, pressed), { open: [0, 2], hidden: [] });
});

void test("the helpers of a run the person stopped stay until a newer run starts", () => {
  const stopped = [run, helper("turnEnded"), ended("byPerson")];
  assert.deepEqual(stateOf(stopped), { open: [0], hidden: [] });
  assert.deepEqual(stateOf([...stopped, live]), { open: [3], hidden: [1] });
});

void test("messages of the person one after another join, and nothing else does", () => {
  const joins = joinsOf([wrote("One"), wrote("Two"), wrote("Three"), run, wrote("Four"), said]);
  assert.deepEqual(
    [...joins],
    [
      [0, { before: false, after: true }],
      [1, { before: true, after: true }],
      [2, { before: true, after: false }],
    ],
  );
});

// The council found the bubble's corner flattened toward its own pictures (2026-12-09).
void test("a message with pictures joins only the one after it, as its pictures stand before its bubble", () => {
  const pictures = [{ id: 1, name: "form.png" }];
  const pictured: FeedItem = { kind: "person", at, text: "Two", pictures };
  const joins = joinsOf([wrote("One"), pictured, wrote("Three")]);
  assert.deepEqual(
    [...joins],
    [
      [1, { before: false, after: true }],
      [2, { before: true, after: false }],
    ],
  );
});

void test("a message about fields joins only the one after it, as their chips stand before its bubble", () => {
  const page = "https://jobs.example.com/apply";
  const fields = [{ question: "City", kind: "textbox" as const, nth: 1, of: 1, page }];
  const pointed: FeedItem = { kind: "person", at, text: "Two", fields };
  assert.deepEqual(
    [...joinsOf([wrote("One"), pointed, wrote("Three")])],
    [
      [1, { before: false, after: true }],
      [2, { before: true, after: false }],
    ],
  );
});

void test("an unfamiliar file leaves a gap between its message and the one before it", () => {
  const otherFiles = [{ id: 1, name: "sample.example" }];
  const sent: FeedItem = { kind: "person", at, text: "Two", otherFiles };
  assert.equal(joinsOf([wrote("One"), sent]).size, 0);
});

// The council found a row keyed by its place lost the person's press when a row before it came
// or went, as the question about a provider goes once it is answered (2026-12-09).
void test("an entry keeps its key when one before it comes or goes, and two of one kind and time differ", () => {
  const later = new Date("2026-03-02T09:05:00Z");
  const asked: FeedItem = { kind: "provider", at, provider: "OpenAI" };
  const long: FeedItem = { kind: "person", at: later, text: "A long message" };
  const working: FeedItem = { ...run, at: later };
  const [, kept, worked] = keysOf([asked, long, working]);
  assert.deepEqual(keysOf([long, working]), [kept, worked]);
  const keys = keysOf([wrote("One"), wrote("One"), run]);
  assert.equal(new Set(keys).size, 3);
});

const asideRun: FeedItem = { kind: "run", at, seconds: 4, steps: [], aside: 1 };
const asideSaid: FeedItem = { kind: "agent", at, text: { en: "Done", ar: "Done" }, aside: 1 };

void test("the line of what was set aside runs along messages, replies and runs, and a card breaks it", () => {
  const line: FeedItem = { kind: "cleared", at, rewind: 1 };
  const aside: FeedItem = { kind: "person", at, text: "In May.", aside: 1 };
  const site: FeedItem = { kind: "site", at, address: "jobs.example", answer: "yes" };
  const feed = [wrote("Go"), run, aside, asideRun, site, asideSaid, line, wrote("In June.")];
  assert.deepEqual(
    [...asidesOf(feed, new Set())],
    [
      [2, { first: true, on: true }],
      [3, { first: false, on: false }],
      [5, { first: true, on: false }],
    ],
  );
});

void test("a helper a folded run hides neither breaks the line nor draws it past the last entry", () => {
  const line: FeedItem = { kind: "cleared", at, rewind: 1 };
  const over = helper("finished");
  const feed = [asideRun, over, asideSaid, over, line];
  assert.deepEqual(
    [...asidesOf(feed, new Set([1, 3]))],
    [
      [0, { first: true, on: true }],
      [2, { first: false, on: false }],
    ],
  );
  assert.deepEqual([...asidesOf(feed, new Set())].at(0), [0, { first: true, on: false }]);
});

// The site's card kept a small feed at its start, so what the person asked a helper stood out of
// view under it (#495, helper-waits.e2e.ts).
void test("a message, an ask of the person's own to a helper and a way back each count as theirs", () => {
  const own: FeedItem = {
    kind: "helper",
    at,
    id: 4,
    state: "working",
    seconds: 5,
    forPerson: true,
  };
  const back: FeedItem = { kind: "cleared", at, rewind: 1 };
  const words: FeedItem = { kind: "cleared", at, wantsWords: true };
  assert.equal(ownEntries([run, said, helper("working"), words, ended("byPerson")]), 0);
  assert.equal(ownEntries([wrote("Go"), run, own, back, said]), 3);
});
