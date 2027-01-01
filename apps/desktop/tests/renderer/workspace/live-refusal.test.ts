import assert from "node:assert/strict";
import { test } from "node:test";
import { applicationOf } from "../../../src/renderer/workspace/live-job.ts";
import type { FeedEvent } from "../../../src/shared/job.ts";
import { at, NOW, run, view, WORDS } from "./fill-view.ts";

void test("an earlier refusal offers no retry during or after a successful retry", () => {
  const refusal: FeedEvent = { kind: "ended", reason: "notPublic", at: at(5) };
  for (const state of ["working", "ended"] as const) {
    const source = view([run([refusal]), run([], state, 2)], { working: state === "working" });
    const shown = applicationOf(source, WORDS, NOW);
    assert.deepEqual(shown.feed.at(-2), {
      kind: "ended",
      at: new Date(at(5)),
      reason: "notPublicSaved",
    });
  }
});

void test("a later question never sends the person back to a retry or an answered card", () => {
  const refusal: FeedEvent = { kind: "ended", reason: "notPublic", at: at(5) };
  const question: FeedEvent = {
    kind: "question",
    number: 1,
    question: "When can you start?",
    draft: "",
    saveable: true,
    at: at(10),
  };
  const answer: FeedEvent = {
    kind: "answer",
    number: 1,
    text: "In June",
    saved: false,
    at: at(20),
  };
  const source = view(
    [
      run([refusal]),
      run([question, { ...refusal, at: at(15) }, answer], "ended", 2),
      run([{ ...question, number: 2, question: "Which office?", at: at(30) }], "ended", 3),
    ],
    { fillDue: false },
  );
  const shown = applicationOf(source, WORDS, NOW);
  assert.equal(shown.waiting, "question");
  assert.deepEqual(
    shown.feed.flatMap((item) => (item.kind === "ended" ? [item.reason] : [])),
    ["notPublicSaved", "notPublicSaved"],
  );
  const cards = shown.feed.filter((item) => item.kind === "question");
  assert.deepEqual(
    cards.map((card) => [card.number, card.draft, card.sentAt]),
    [
      [1, "In June", new Date(at(20))],
      [2, "", undefined],
    ],
  );
});

void test("a closed posting never invites a retry of a refused page", () => {
  const refusal: FeedEvent = { kind: "ended", reason: "notPublic", at: at(25) };
  const source = view([run([refusal])]);
  const closed = (second: number) => ({
    ...source,
    application: { ...source.application, postingClosedAt: at(second) },
  });
  const during = applicationOf(closed(24), WORDS, NOW);
  assert.deepEqual(
    during.feed.map((item) => item.kind),
    ["person", "run", "closed"],
  );
  const later = applicationOf(closed(26), WORDS, NOW);
  assert.deepEqual(later.feed.at(-2), {
    kind: "ended",
    at: new Date(at(25)),
    reason: "notPublicSaved",
  });
});
