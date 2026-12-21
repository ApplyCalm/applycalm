// A run a newer build ended, for a reason this build has no words for (Next 323), and a run that
// holds events a newer build saved that this build can't show (Next 339).
import assert from "node:assert/strict";
import { test } from "node:test";
import { applicationOf } from "../../../src/renderer/workspace/live-job.ts";
import type { FeedEvent } from "../../../src/shared/job.ts";
import { at, run, view, NOW, WORDS } from "./fill-view.ts";

void test("a run a newer build ended says so, and keeps what Codex said", () => {
  const later = run(
    [{ kind: "ended", reason: "laterReason", said: "Codex stopped.", at: at(27) }],
    "failed",
  );
  const { feed } = applicationOf(view([later]), WORDS, NOW);
  assert.deepEqual(feed.at(-1), {
    kind: "ended",
    at: new Date(at(27)),
    reason: "laterBuild",
    said: "Codex stopped.",
  });
});

// Made-up data only (AGENTS.md, rule 8).
const HELD: FeedEvent = { kind: "held", form: "4f0c", site: "kestrel.example", at: at(14) };
// The held form ended unsent after the next run started, so its end was added to this run.
const HELD_ENDED: FeedEvent = { kind: "heldEnded", form: "4f0c", sent: false, at: at(50) };

/** The feed's mark of events a newer build saved, with the line before it and the one after. */
function markIn(feed: ReturnType<typeof applicationOf>["feed"]) {
  const index = feed.findIndex((item) => item.kind === "hidden");
  return { kinds: feed.slice(index - 1, index + 2).map((item) => item.kind), mark: feed[index] };
}

void test("a run that holds events this build can't show says so after its own, before the next run", () => {
  const read: FeedEvent = { kind: "step", step: "readJob", at: at(12) };
  const first = { ...run([read, HELD]), hidden: 2 };
  const second = { ...run([], "ended", 2), startedAt: at(45) };
  const { kinds, mark } = markIn(applicationOf(view([first, second]), WORDS, NOW).feed);
  assert.deepEqual(kinds, ["held", "hidden", "run"]);
  assert.deepEqual(mark, { kind: "hidden", at: new Date(at(14)) });
});

void test("the mark of events a run can't show comes no later than the next run's start", () => {
  const first = { ...run([HELD, HELD_ENDED]), hidden: 1 };
  const second = { ...run([], "ended", 2), startedAt: at(45) };
  const { mark } = markIn(applicationOf(view([first, second]), WORDS, NOW).feed);
  assert.deepEqual(mark, { kind: "hidden", at: new Date(at(45)) });
});

void test("the mark of events a run can't show comes no later than the posting's closing", () => {
  const shown = view([{ ...run([HELD, HELD_ENDED]), hidden: 1 }]);
  const closed = { ...shown.application, postingClosedAt: at(30) };
  const { kinds, mark } = markIn(applicationOf({ ...shown, application: closed }, WORDS, NOW).feed);
  assert.deepEqual(kinds, ["held", "hidden", "closed"]);
  assert.deepEqual(mark, { kind: "hidden", at: new Date(at(30)) });
});

void test("a run that holds every event this build can show says nothing of them", () => {
  const { feed } = applicationOf(view([run([])]), WORDS, NOW);
  assert.equal(
    feed.some((item) => item.kind === "hidden"),
    false,
  );
});
