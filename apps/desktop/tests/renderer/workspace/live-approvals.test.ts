// The card of what the agent asks before it acts, in a run with the person's own setup
// (ARCHITECTURE §3.3): it asks only while the request waits, and then says how that ended.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { WaitingApproval } from "../../../src/shared/approvals.ts";
import type { Helper } from "../../../src/shared/helpers.ts";
import type { FeedEvent } from "../../../src/shared/job.ts";
import { applicationOf } from "../../../src/renderer/workspace/live-job.ts";
import { at, NOW, run, view, WORDS } from "./fill-view.ts";

// Made-up data only (AGENTS.md, rule 8).
const asked = (number: number, second: number): FeedEvent => ({
  kind: "approval",
  number,
  asks: "command",
  at: at(second),
});
const ended = (
  number: number,
  answer: "allowed" | "refused" | "unanswered" | "overtaken",
  second: number,
): FeedEvent => ({ kind: "approvalAnswer", number, answer, at: at(second) });
const waits = (id: number, number: number): WaitingApproval => ({
  run: id,
  number,
  ask: { kind: "command", command: "pwd", access: [] },
});
const HELPER: Helper = {
  id: 2,
  run: 1,
  startedAt: at(14),
  workedFrom: null,
  endedAt: null,
  task: "Check the gaps.",
  agent: null,
  asker: "agent",
  state: "asking",
  why: null,
  result: null,
};
const shown = (runs: readonly (readonly FeedEvent[])[], approvals: readonly WaitingApproval[]) => {
  const saved = runs.map((events, index) => ({ ...run(events), id: index + 1 }));
  return applicationOf({ ...view(saved), approvals }, WORDS, NOW);
};
const cards = (application: ReturnType<typeof shown>) =>
  application.feed.filter((item) => item.kind === "approval");

void test("a request that waits shows what it asks for, and the application waits on it", () => {
  const application = shown([[asked(1, 12)]], [waits(1, 1)]);
  assert.equal(application.waiting, "approval");
  assert.deepEqual(cards(application), [
    { kind: "approval", at: new Date(at(12)), number: 1, asks: "command", waiting: waits(1, 1) },
  ]);
});

/** What an application with a helper that waits for a yes waits on, beside `approvals`. */
const besideHelper = (approvals: readonly WaitingApproval[]) => {
  const saved = view([run([asked(1, 12)])], { helpers: [HELPER] });
  return applicationOf({ ...saved, approvals }, WORDS, NOW).waiting;
};

void test("what stops the agent is named before a helper that waits for a yes", () => {
  const question = { ...waits(1, 1), ask: { kind: "questions", questions: [] } } as const;
  assert.deepEqual(
    [besideHelper([waits(1, 1)]), besideHelper([question]), besideHelper([])],
    ["approval", "question", "helper"],
  );
});

const JOB = { company: "Harbor Grid", role: "Designer" };
const suggests = (number: number, second: number): FeedEvent => ({
  kind: "approval",
  number,
  asks: "application",
  job: JOB,
  at: at(second),
});

void test("an application whose agent suggests another waits on that suggestion", () => {
  const ask = { kind: "application", ...JOB } as const;
  assert.equal(shown([[suggests(1, 12)]], [{ run: 1, number: 1, ask }]).waiting, "suggestion");
});

const writes = (number: number, second: number) =>
  ({ kind: "approval", number, asks: "message", to: 9, at: at(second) }) as const;

void test("a message for another application waits as a suggestion, and its line names where to", () => {
  const to = { id: 9, ...JOB };
  const ask = { kind: "message", to: 9, ...JOB, text: "Two months." } as const;
  assert.equal(shown([[writes(1, 12)]], [{ run: 1, number: 1, ask }]).waiting, "suggestion");
  const events = [{ ...writes(1, 12), named: to }, ended(1, "allowed", 13), writes(2, 14)];
  assert.deepEqual(
    cards(shown([[...events, ended(2, "refused", 15)]], [])).map((card) => card.to),
    [to, undefined],
  );
});

void test("the line of a suggestion keeps its job, and an added one its application", () => {
  const grid = { id: 9, ...JOB };
  const { job: _, ...unnamed } = { job: JOB, ...suggests(2, 14) };
  const yes = { kind: "approvalAnswer", number: 2, answer: "allowed", added: 9 } as const;
  const events = [suggests(1, 12), ended(1, "refused", 13), unnamed];
  assert.deepEqual(
    cards(shown([[...events, { ...yes, named: grid, at: at(15) }]], [])).map(
      ({ answer, job, added }) => ({ answer, job, added }),
    ),
    [
      { answer: "refused", job: JOB, added: undefined },
      { answer: "allowed", job: undefined, added: grid },
    ],
  );
});

void test("an application whose agent asks a question first waits on that question", () => {
  const events = [{ ...asked(1, 12), asks: "questions" } as const, asked(2, 13)];
  const question = { ...waits(1, 1), ask: { kind: "questions", questions: [] } } as const;
  assert.equal(shown([events], [question, waits(1, 2)]).waiting, "question");
  assert.equal(shown([events], [waits(1, 2), question]).waiting, "approval");
});

void test("each answer ends its own request, in the run that asked", () => {
  const first = [asked(1, 10), ended(1, "refused", 11)];
  const second = [asked(1, 12), asked(2, 13), ended(1, "allowed", 14)];
  const application = shown([first, second], [waits(2, 2)]);
  assert.deepEqual(
    cards(application).map(({ number, answer, waiting }) => [number, answer, waiting?.run]),
    [
      [1, "refused", undefined],
      [1, "allowed", undefined],
      [2, undefined, 2],
    ],
  );
});

void test("a step in the page the person allowed leaves no line, and any other end leaves one", () => {
  const ends = ["allowed", "refused", "unanswered", "overtaken"] as const;
  const events = ends.flatMap((answer, index) => [
    { ...asked(index + 1, 10 + index * 2), asks: "steps" } as const,
    ended(index + 1, answer, 11 + index * 2),
  ]);
  assert.deepEqual(
    cards(shown([events], [])).map(({ number, answer }) => [number, answer]),
    [
      [2, "refused"],
      [3, "unanswered"],
      [4, "overtaken"],
    ],
  );
});

void test("a request no longer waiting, with no end kept, asks for nothing", () => {
  const application = shown([[asked(1, 12)]], []);
  assert.notEqual(application.waiting, "approval");
  assert.deepEqual(cards(application), [
    { kind: "approval", at: new Date(at(12)), number: 1, asks: "command" },
  ]);
});
