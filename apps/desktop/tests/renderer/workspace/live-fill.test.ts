// The fill turn in the live Workspace (Questions 14): the fields the agent filled on one step row,
// who drives the tab, the agent's words when it handed the tab over, the ready card, and Hand back.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { FeedEvent, JobRun, JobView } from "../../../src/shared/job.ts";
import { applicationOf } from "../../../src/renderer/workspace/live-job.ts";

// Made-up data only (AGENTS.md, rule 8).
const WORDS = { newApplication: "New application", language: "en" } as const;
const at = (second: number) => `2026-12-03T11:19:${String(second).padStart(2, "0")}.000Z`;
const NOW = new Date(at(50));

const kestrel: JobView["application"] = {
  id: "7",
  company: "Kestrel Maps",
  role: "Frontend Engineer, Maps",
  location: "Lisbon",
  sourceUrl: "https://kestrelmaps.example/careers/frontend-maps",
  route: "site",
  status: "inProgress",
  changedAt: at(0),
  postingClosedAt: null,
};

interface Shape {
  readonly working?: boolean;
  readonly drives?: boolean;
  readonly fillDue?: boolean;
  readonly status?: JobView["application"]["status"];
}

const view = (runs: readonly JobRun[], shape: Shape = {}): JobView => ({
  application: { ...kestrel, status: shape.status ?? "inProgress" },
  runs,
  working: shape.working ?? false,
  codexVersion: "0.173.0",
  fit: null,
  cvs: [],
  tailored: null,
  drives: shape.drives ?? false,
  fillDue: shape.fillDue ?? true,
});
const run = (events: readonly FeedEvent[], state: JobRun["state"] = "ended"): JobRun => ({
  state,
  startedAt: at(0),
  endedAt: state === "working" ? null : at(40),
  events,
});
const filled = (field: string, second: number, from: "profile" | "other" = "profile") =>
  ({ kind: "filled", field, from, at: at(second) }) as const;
const attached: FeedEvent = { kind: "attached", field: "Resume/CV", file: "resume.pdf", at: at(9) };
const FILLING: readonly FeedEvent[] = [
  filled("First name", 3),
  filled("Last name", 4),
  filled("Email", 5),
  // The agent fixed a field it filled before, which the row names once.
  filled("First name", 6),
  attached,
  filled("Phone", 12),
];
const READY = "I filled the form and attached your CV. Read it, then press Submit.";
const NEXT = "I filled your name and email. Press Next, then Hand back.";
const handoff = (reason: "ready_to_submit" | "button_needs_human", message: string) =>
  ({ kind: "handoff", reason, message, at: at(30) }) as const;

const lineOf = (shown: ReturnType<typeof applicationOf>) =>
  shown.feed.findLast((item) => item.kind === "run");

void test("a fill turn at work drives the tab, and the fields it filled one after another share a row", () => {
  const shown = applicationOf(
    view([run(FILLING, "working")], { working: true, drives: true }),
    WORDS,
    NOW,
  );
  assert.deepEqual(
    [shown.agentDriving, shown.agentReads, shown.handBack],
    [true, undefined, undefined],
  );
  const line = lineOf(shown);
  assert.deepEqual(line?.kind === "run" && line.steps, [
    { at: new Date(at(3)), step: "filledFields", detail: "First name, Last name, Email" },
    { at: new Date(at(9)), step: "attachedCv", detail: "resume.pdf" },
    { at: new Date(at(12)), step: "filledFields", detail: "Phone" },
  ]);
});

void test("a form ready to submit shows the agent's words and the ready card, and waits as ready", () => {
  const events = [
    ...FILLING,
    filled("Why Kestrel?", 20, "other"),
    handoff("ready_to_submit", READY),
  ];
  const shown = applicationOf(view([run(events)], { fillDue: false, status: "ready" }), WORDS, NOW);
  assert.deepEqual([shown.waiting, shown.handBack, shown.status], ["ready", undefined, "ready"]);
  assert.deepEqual(shown.feed.slice(-2), [
    { kind: "agent", at: new Date(at(30)), text: { en: READY, ar: READY } },
    // Each field once: First name, Last name, Email, Phone and the free answer.
    {
      kind: "ready",
      at: new Date(at(30)),
      filled: 5,
      fromProfile: 4,
      fromSaved: 0,
      answered: 0,
      file: "resume.pdf",
    },
  ]);
});

void test("after its handoff the person drives the tab, though the turn may still be ending", () => {
  const events = [...FILLING, handoff("ready_to_submit", READY)];
  const ending = view([run(events, "working")], { working: true, drives: true, fillDue: false });
  assert.equal(applicationOf(ending, WORDS, NOW).agentDriving, false);
});

void test("a form that goes on only after a button waits on the person, with Hand back", () => {
  const events = [filled("First name", 3), handoff("button_needs_human", NEXT)];
  const shown = applicationOf(view([run(events)], { status: "needsYou" }), WORDS, NOW);
  assert.deepEqual([shown.waiting, shown.handBack, shown.agentDriving], ["form", true, false]);
  assert.deepEqual(shown.feed.at(-1), {
    kind: "agent",
    at: new Date(at(30)),
    text: { en: NEXT, ar: NEXT },
  });
});

void test("the person's Take control ends the turn with its note, and Hand back goes on", () => {
  const took: FeedEvent = { kind: "ended", reason: "tookControl", at: at(15) };
  const shown = applicationOf(view([run([filled("First name", 3), took])]), WORDS, NOW);
  assert.deepEqual([shown.waiting, shown.handBack], [undefined, true]);
  assert.deepEqual(shown.feed.at(-1), {
    kind: "ended",
    at: new Date(at(15)),
    reason: "tookControl",
    version: "0.173.0",
  });
});

void test("a turn that reads, not fills, drives the tab only to read", () => {
  const reading = view([run([], "working")], { working: true, drives: false, fillDue: false });
  const shown = applicationOf(reading, WORDS, NOW);
  assert.deepEqual([shown.agentDriving, shown.agentReads, shown.handBack], [true, true, undefined]);
});
