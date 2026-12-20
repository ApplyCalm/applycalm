// A run a newer build ended, for a reason this build has no words for (Next 323).
import assert from "node:assert/strict";
import { test } from "node:test";
import { applicationOf } from "../../../src/renderer/workspace/live-job.ts";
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
