// The end of a run at its account's usage limit: what it offers now, and what an earlier one says.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { FeedEvent, JobView } from "../../../src/shared/job.ts";
import { applicationOf } from "../../../src/renderer/workspace/live-job.ts";
import { at, NOW, run, view, WORDS } from "./fill-view.ts";

// Made-up data only (AGENTS.md, rule 8).
const RESET = "2026-12-03T14:00:00.000Z";
const used = (of: Partial<Extract<FeedEvent, { kind: "agentUsed" }>> = {}): FeedEvent => ({
  kind: "agentUsed",
  account: null,
  accountName: null,
  model: null,
  effort: null,
  serviceTier: null,
  at: at(1),
  ...of,
});
const limit = (resetsAt?: string): FeedEvent => ({
  kind: "ended",
  reason: "usageLimit",
  said: "You have hit your limit.",
  ...(resetsAt === undefined ? {} : { resetsAt }),
  at: at(30),
});
const claude = { cli: "claude", model: "claude/opus" } as const;

const limitsOf = (source: JobView) =>
  applicationOf(source, WORDS, NOW).feed.flatMap((item) =>
    item.kind === "ended" ? [item.limit] : [],
  );
const withAgent = (source: JobView, agent: Partial<JobView["agent"]>): JobView => ({
  ...source,
  agent: { ...source.agent, ...agent },
});

void test("the latest end says when the limit resets, and offers to go on by itself then", () => {
  assert.deepEqual(limitsOf(view([run([used(), limit(RESET)], "failed")])), [
    { ran: "codex", now: { resetsAt: new Date(RESET), canWait: true } },
  ]);
});

void test("a tool that did not say when leaves the time out", () => {
  const source = withAgent(view([run([used(claude), limit()], "failed")]), claude);
  assert.deepEqual(limitsOf(source), [{ ran: "claude", now: { canWait: true } }]);
});

void test("each agent is named by the one that ran", () => {
  const names = [
    { pi: true, model: "openai/one" },
    { openCode: true, model: "openai/one" },
  ] as const;
  assert.deepEqual(
    names.map((of) => limitsOf(view([run([used(of), limit()], "failed")]))[0]?.ran),
    ["pi", "opencode"],
  );
});

void test("an agent of another account has nothing to wait for", () => {
  const source = withAgent(view([run([used(), limit(RESET)], "failed")]), claude);
  assert.deepEqual(limitsOf(source), [{ ran: "codex", now: { resetsAt: new Date(RESET) } }]);
});

void test("an application that waits says when it goes on, which a longer snooze moves", () => {
  const woken = "2026-12-04T09:00:00.000Z";
  const source = { ...view([run([used(), limit(RESET)], "failed")]), limitWait: woken };
  const { resetsAt, waitsFor } = limitsOf(source)[0]?.now ?? {};
  assert.deepEqual([resetsAt, waitsFor], [new Date(RESET), new Date(woken)]);
});

void test("an earlier end only names who reached the limit, as it does once a turn works", () => {
  const first = run([used(), limit(RESET)], "failed");
  const twice = view([first, run([used(), limit(RESET)], "failed", 2)]);
  assert.deepEqual(limitsOf(twice)[0], { ran: "codex" });
  assert.notEqual(limitsOf(twice)[1]?.now, undefined);
  assert.deepEqual(limitsOf(view([first], { working: true })), [{ ran: "codex" }]);
});
