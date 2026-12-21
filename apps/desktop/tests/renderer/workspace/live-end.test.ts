// A run's end in the feed, worded for the agent that ran it and the work still left (Next 338).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { FeedEvent, JobView } from "../../../src/shared/job.ts";
import { applicationOf } from "../../../src/renderer/workspace/live-job.ts";
import { at, NOW, run, view, WORDS } from "./fill-view.ts";

// Made-up data only (AGENTS.md, rule 8).
const SITE = "apply.workable.example";
const used = (pi: boolean): FeedEvent => ({
  kind: "agentUsed",
  ...(pi ? { pi: true } : {}),
  account: null,
  accountName: null,
  model: pi ? "openai/sample" : null,
  effort: null,
  serviceTier: null,
  at: at(1),
});
const pictures: FeedEvent = { kind: "ended", reason: "picturesUnsupported", at: at(5) };
const stopped: FeedEvent = { kind: "ended", reason: "byPerson", at: at(30) };
const held: FeedEvent = { kind: "held", form: "4f0c", site: SITE, at: at(12) };
const letGo = (second: number): FeedEvent => ({ kind: "heldLetGo", form: "4f0c", at: at(second) });

/** Run `id` of `events`, started at second `second`. */
const runFrom = (id: number, second: number, events: readonly FeedEvent[]) => ({
  ...run(events, "ended", id),
  startedAt: at(second),
});

/** The reasons of the ends the feed of `source` shows. */
const endsOf = (source: JobView) =>
  applicationOf(source, WORDS, NOW).feed.flatMap((item) =>
    item.kind === "ended" ? [item.reason] : [],
  );

void test("a picture failure names the agent that ran, not the one picked since", () => {
  const ranPi = view([run([used(true), pictures], "failed")]);
  assert.deepEqual(endsOf(ranPi), ["piPictures"]);
  const ranCodex = view([run([used(false), pictures], "failed")]);
  const pickedPi = { ...ranCodex, agent: { ...ranCodex.agent, pi: true as const } };
  assert.deepEqual(endsOf(pickedPi), ["picturesUnsupported"]);
});

void test("a job link's turn the person's Send it ended says they sent the form, in its run or a later one", () => {
  const sameRun = view([run([used(false), held, letGo(20), stopped])], { fillDue: false });
  assert.deepEqual(endsOf(sameRun), ["sentForm"]);
  // Send it notes the form let go on the run that held it, though a newer run ends.
  const later = [
    runFrom(1, 0, [used(false), held, letGo(20)]),
    runFrom(2, 15, [used(false), stopped]),
  ];
  assert.deepEqual(endsOf(view(later, { fillDue: false })), ["sentForm"]);
});

void test("a Stop with no Send it since its run started stays the person's Stop", () => {
  const before = [
    runFrom(1, 0, [used(false), held, letGo(12)]),
    runFrom(2, 15, [used(false), stopped]),
  ];
  assert.deepEqual(endsOf(view(before, { fillDue: false })), ["byPerson"]);
});

void test("a refused page asks for no answer once the application left work", () => {
  const question: FeedEvent = {
    kind: "question",
    number: 1,
    question: "When can you start?",
    draft: "",
    saveable: true,
    at: at(10),
  };
  const refusal: FeedEvent = { kind: "ended", reason: "notPublic", at: at(15) };
  const runs = [run([question, refusal])];
  assert.deepEqual(endsOf(view(runs, { fillDue: false })), ["notPublicQuestion"]);
  for (const status of ["applied", "archived"] as const)
    assert.deepEqual(endsOf(view(runs, { fillDue: false, status })), ["notPublicSaved"], status);
});
