// The end of a run at its account's usage limit: what it offers now, and what an earlier one says.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { FeedEvent, JobView } from "../../../src/shared/job.ts";
import { limitStepOf } from "../../../src/renderer/workspace/limit-end.ts";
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
/** The end at the limit as the newest of its application, with what else its view says. */
const ended = (more: Partial<JobView> = {}): JobView => ({
  ...view([run([used(), limit(RESET)], "failed")]),
  ...more,
});
const saysOf = (source: JobView) =>
  applicationOf(source, WORDS, NOW).feed.flatMap((item) =>
    item.kind === "ended" ? [item.said] : [],
  );

void test("the latest end says when the limit resets, and offers to go on by itself then", () => {
  const source = ended({ limitGoesOn: true });
  assert.deepEqual(limitsOf(source), [
    { ran: "codex", now: { run: 1, resetsAt: new Date(RESET), canWait: true } },
  ]);
});

void test("a tool that did not say when leaves the time out", () => {
  const source = view([run([used(claude), limit()], "failed")]);
  assert.deepEqual(limitsOf(source), [{ ran: "claude", now: { run: 1 } }]);
});

void test("the tool's own words stand in for a time it did not give, and go once it gave one", () => {
  assert.deepEqual(saysOf(view([run([used(), limit()], "failed")])), ["You have hit your limit."]);
  assert.deepEqual(saysOf(ended()), [undefined]);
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
  const source = ended();
  assert.deepEqual(limitsOf(source), [
    { ran: "codex", now: { run: 1, resetsAt: new Date(RESET) } },
  ]);
});

void test("a yes that held no more is told, and going on by itself is offered no second time", () => {
  const source = ended({
    limitGoesOn: true,
    limitLapsed: true,
  });
  assert.deepEqual(limitsOf(source), [
    { ran: "codex", now: { run: 1, resetsAt: new Date(RESET), lapsed: true } },
  ]);
});

void test("one that stands in the line has its ways on beside the line's own notice", () => {
  const source = ended({ waitsInLine: true });
  assert.deepEqual(limitsOf(source), [{ ran: "codex" }]);
});

void test("the steps to a reset, by the clock", () => {
  const [before, resetsAt, later] = [new Date(1000), new Date(2000), new Date(3000)];
  assert.equal(limitStepOf({ run: 1 }, before), "untimed");
  assert.equal(limitStepOf({ run: 1, resetsAt }, before), "ahead");
  assert.equal(limitStepOf({ run: 1, resetsAt }, resetsAt), "reset");
  // A longer snooze is what an application waits for, past the reset.
  assert.equal(limitStepOf({ run: 1, resetsAt, waitsFor: later }, resetsAt), "waits");
  assert.equal(limitStepOf({ run: 1, resetsAt, waitsFor: later }, later), "soon");
});

void test("an application that waits says when it goes on, which a longer snooze moves", () => {
  const woken = "2026-12-04T09:00:00.000Z";
  const source = ended({ limitWait: woken });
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

void test("the latest end offers the fallback agent that can go on in its place", () => {
  const { kind: _kind, at: _at, ...fallback } = { ...used(claude), ...claude, accountName: null };
  const limitFallback = { ...fallback, account: null, effort: null, serviceTier: null };
  assert.deepEqual(limitsOf(ended({ limitFallback })), [
    { ran: "codex", now: { run: 1, resetsAt: new Date(RESET), fallback: limitFallback } },
  ]);
  assert.deepEqual(limitsOf(ended({ limitFallback, working: true })), [{ ran: "codex" }]);
  // One that started from words has no link yet, so that agent searches first.
  const source = ended({ limitFallback });
  const unlinked = { ...source, application: { ...source.application, sourceUrl: null } };
  assert.equal(limitsOf(unlinked)[0]?.now?.searches, true);
});
