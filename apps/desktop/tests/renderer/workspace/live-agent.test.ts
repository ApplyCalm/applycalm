// The feed's line when another agent takes an application over (T3_FEATURES row 68): a run that
// used another Codex account, model, effort or speed than the run before it says which, as T3
// Code's handoff line does.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { FeedEvent } from "../../../src/shared/job.ts";
import { applicationOf } from "../../../src/renderer/workspace/live-job.ts";
import { at, NOW, run, view, WORDS } from "./fill-view.ts";

// Made-up data only (AGENTS.md, rule 8).
interface Used {
  readonly account: string | null;
  readonly accountName: string | null;
  readonly model: string | null;
  readonly effort: string | null;
  readonly serviceTier: string | null;
}
const OWN: Used = {
  account: null,
  accountName: null,
  model: null,
  effort: null,
  serviceTier: null,
};
const WORK: Used = {
  account: "codex-11111111-1111-4111-8111-111111111111",
  accountName: "Work",
  model: "gpt-made-up",
  effort: "high",
  serviceTier: "priority",
};
const used = (agent: Used, second: number): FeedEvent => ({
  kind: "agentUsed",
  ...agent,
  at: at(second),
});
const said = (second: number): FeedEvent => ({ kind: "agent", text: "Done.", at: at(second) });

const feedOf = (runs: readonly (readonly FeedEvent[])[]) =>
  applicationOf(view(runs.map((events) => run(events))), WORDS, NOW).feed.map((item) =>
    item.kind === "tookOver" ? item : item.kind,
  );

const words = ({ accountName, model, effort, serviceTier }: Used) => ({
  name: accountName,
  model,
  effort,
  serviceTier,
});

void test("a run on another agent than the run before it starts with the line that names both", () => {
  assert.deepEqual(
    feedOf([
      [used(OWN, 1), said(2)],
      [used(WORK, 10), said(11)],
    ]),
    [
      "person",
      "run",
      "agent",
      { kind: "tookOver", at: new Date(at(10)), from: words(OWN), to: words(WORK) },
      "run",
      "agent",
    ],
  );
});

void test("a run on the same agent, the first run and a run kept before runs named theirs, say nothing", () => {
  assert.deepEqual(feedOf([[said(1)], [used(WORK, 10)], [used(WORK, 20)]]), [
    "person",
    "run",
    "agent",
    "run",
    "run",
  ]);
});

void test("Standard and Codex's own speed are one agent, as its name shows neither", () => {
  const standard = { ...OWN, serviceTier: "default" };
  assert.deepEqual(feedOf([[used(OWN, 1)], [used(standard, 10)], [used(OWN, 20)]]), [
    "person",
    "run",
    "run",
    "run",
  ]);
});

void test("a change of model, effort or speed alone is another agent, and a renamed account is not", () => {
  const faster = { ...WORK, serviceTier: null };
  const renamed = { ...WORK, accountName: "Job search" };
  const feed = feedOf([[used(WORK, 1)], [used(renamed, 10)], [used(faster, 20)]]);
  assert.deepEqual(feed, [
    "person",
    "run",
    "run",
    { kind: "tookOver", at: new Date(at(20)), from: words(renamed), to: words(faster) },
    "run",
  ]);
});
