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

void test("a run that holds events this build can't show says so after its own, before the next run", () => {
  const read: FeedEvent = { kind: "step", step: "readJob", at: at(12) };
  const first = { ...run([read]), hidden: 2 };
  const second = { ...run([], "ended", 2), startedAt: at(45) };
  const { feed } = applicationOf(view([first, second]), WORDS, NOW);
  const kinds = feed.map((item) => item.kind);
  assert.deepEqual(kinds.slice(kinds.indexOf("hidden") - 1), ["run", "hidden", "run"]);
  assert.deepEqual(
    feed.find((item) => item.kind === "hidden"),
    { kind: "hidden", at: new Date(at(12)) },
  );
});

void test("a run that holds every event this build can show says nothing of them", () => {
  const { feed } = applicationOf(view([run([])]), WORDS, NOW);
  assert.equal(
    feed.some((item) => item.kind === "hidden"),
    false,
  );
});
