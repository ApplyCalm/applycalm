// The feed's line when another agent takes an application over (T3_FEATURES row 68): a run that
// used another Codex account, model, effort or speed than the run before it says which, as T3
// Code's handoff line does.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { FeedEvent } from "../../../src/shared/job.ts";
import { sideOf, wordOf } from "../../../src/renderer/workspace/live-agent.ts";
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

// A run names its agent as it starts, so each run here starts at its first event.
const startedAt = (events: readonly FeedEvent[]) => ({
  ...run(events),
  startedAt: events[0]?.at ?? at(0),
});
const feedOf = (runs: readonly (readonly FeedEvent[])[]) =>
  applicationOf(view(runs.map(startedAt)), WORDS, NOW).feed.map((item) =>
    item.kind === "tookOver" ? item : item.kind,
  );

const words = ({ accountName, model, effort, serviceTier }: Used) => ({
  name: accountName,
  model,
  effort,
  serviceTier,
});

// The line stands over its run, so it takes the run's start: a minute that turns between the
// start and the agent's record reads the same on both (council of agent-row).
void test("a change's line takes its run's start, so it never reads later than the run under it", () => {
  const start = "2026-12-03T11:20:59.999Z";
  const record = "2026-12-03T11:21:00.001Z";
  const later = { ...run([{ ...used(WORK, 0), at: record }], "ended", 2), startedAt: start };
  const { feed } = applicationOf(view([run([used(OWN, 1)]), later]), WORDS, NOW);
  const times = feed.flatMap((item) =>
    item.kind === "tookOver" || item.kind === "run" ? [item.at] : [],
  );
  assert.deepEqual(times.slice(1), [new Date(start), new Date(start)]);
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
  const other = { ...faster, model: "gpt-other-made-up" };
  const deeper = { ...other, effort: "low" };
  const runs = [
    used(WORK, 1),
    used(renamed, 10),
    used(faster, 20),
    used(other, 30),
    used(deeper, 40),
  ];
  const feed = feedOf(runs.map((event) => [event]));
  assert.deepEqual(feed, [
    "person",
    "run",
    "run",
    {
      kind: "tookOver",
      at: new Date(at(20)),
      from: words(renamed),
      to: words(faster),
      changed: ["speed"],
    },
    "run",
    {
      kind: "tookOver",
      at: new Date(at(30)),
      from: words(faster),
      to: words(other),
      changed: ["model"],
    },
    "run",
    {
      kind: "tookOver",
      at: new Date(at(40)),
      from: words(other),
      to: words(deeper),
      changed: ["effort"],
    },
    "run",
  ]);
});

// The council found a line that read "Fast" on both sides (2026-12-09). Codex names the Fast
// tier `priority`, and `fast` in an older catalog, and both read "Fast" (TraitPickers.tsx).
void test("a run on fast after one on priority is the same agent, as both read Fast", () => {
  const older = { ...WORK, serviceTier: "fast" };
  assert.deepEqual(feedOf([[used(WORK, 1)], [used(older, 10)]]), ["person", "run", "run"]);
});

// A model's, an effort's and a speed's id are Codex's to choose, and an object answers to
// names it does not hold, such as `constructor`.
void test("an id reads as ApplyCalm's word only when the list itself holds it", () => {
  const efforts = { high: "High" };
  assert.equal(wordOf(efforts, "high"), "High");
  for (const id of ["constructor", "__proto__", "toString"])
    assert.equal(wordOf(efforts, id), undefined, id);
});

// T3 Code's line for a switch inside one harness shows only what changed (V2LifecycleRow.tsx).
void test("a change inside one account names what changed, and another account names neither", () => {
  const other = { ...WORK, model: "gpt-other-made-up", effort: "low" };
  const ownOther = { ...OWN, effort: "high" };
  const feed = feedOf([[used(WORK, 1)], [used(other, 10)], [used(OWN, 20)], [used(ownOther, 30)]]);
  assert.deepEqual(feed, [
    "person",
    "run",
    {
      kind: "tookOver",
      at: new Date(at(10)),
      from: words(WORK),
      to: words(other),
      changed: ["model", "effort"],
    },
    "run",
    { kind: "tookOver", at: new Date(at(20)), from: words(other), to: words(OWN) },
    "run",
    {
      kind: "tookOver",
      at: new Date(at(30)),
      from: words(OWN),
      to: words(ownOther),
      changed: ["effort"],
    },
    "run",
  ]);
});

void test("a side of a change reads each changed part, and what Codex chooses itself once", () => {
  assert.deepEqual(sideOf(words(WORK), ["model", "effort"]), [
    { part: "model", id: "gpt-made-up" },
    { part: "effort", id: "high" },
  ]);
  assert.deepEqual(sideOf(words(OWN), ["model", "effort"]), ["default"]);
  assert.deepEqual(sideOf(words({ ...OWN, effort: "low" }), ["model", "effort"]), [
    "default",
    { part: "effort", id: "low" },
  ]);
  // Standard is a speed with a name, whether Codex chose it or the person did.
  assert.deepEqual(sideOf(words(OWN), ["speed"]), [{ part: "speed", id: "default" }]);
  assert.deepEqual(sideOf(words(WORK), ["speed"]), [{ part: "speed", id: "priority" }]);
});
