// The live record of an application beside the Applications list (PRD, Journey B step 9; DESIGN.md,
// The record of an application), and where each row opens (PROGRESS, Questions 16).
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  atWorkNow,
  hrefOf,
  keptOf,
  listedOf,
  settled,
  withSteps,
} from "../../../src/renderer/applications/live-record.ts";
import type { ListedApplication } from "../../../src/shared/applications.ts";
import type { KeptRecord } from "../../../src/shared/record.ts";
import type { LineEntry } from "../../../src/shared/waiting-line.ts";

const entry = (application: string, why: LineEntry["why"] = "turn", room = true): LineEntry => ({
  application,
  why,
  room,
});

// Made-up data only (AGENTS.md, rule 8).
const ROW: ListedApplication = {
  id: "3",
  company: "Orchard Lane",
  role: "Support Engineer",
  location: "Leeds",
  sourceUrl: "https://jobs.example.com/orchard-lane/support",
  route: "site",
  status: "interview",
  changedAt: "2026-12-03T15:00:00.000Z",
  postingClosedAt: null,
};
const RECORD: KeptRecord = {
  application: ROW,
  savedAt: "2026-12-01T09:00:00.000Z",
  site: "apply.workable.example",
  cv: { id: "2", name: "Support", file: "resume.pdf" },
  answers: [{ question: "Why Orchard Lane?", answer: "I garden on weekends." }],
  job: { language: "en", text: ["Orchard Lane plans the volunteers of community gardens."] },
  moves: [
    { status: "applied", at: "2026-12-02T10:00:00.000Z" },
    { status: "interview", at: "2026-12-03T15:00:00.000Z" },
  ],
  workers: [],
  activeMs: 0,
};

void test("a record shows the confirmed site, the CV sent as its CV's first version, the answers and the job", () => {
  const kept = keptOf(RECORD, "New application");
  assert.deepEqual([kept.site, kept.siteConfirmed], ["apply.workable.example", true]);
  assert.deepEqual(kept.cv, {
    from: "2",
    name: "Support",
    version: 1,
    file: "resume.pdf",
    whose: "madePdf",
  });
  assert.deepEqual(kept.answers, RECORD.answers);
  assert.deepEqual(kept.job, RECORD.job);
});

void test("the CV sent says whether its file is the person's own or one ApplyCalm made", () => {
  const cv = { id: "2", name: "Support", file: "original/Rana Example CV.docx" };
  assert.deepEqual(keptOf({ ...RECORD, cv }, "New application").cv, {
    from: "2",
    name: "Support",
    version: 1,
    file: "Rana Example CV.docx",
    whose: "own",
  });
  const word = { ...cv, file: "resume.docx" };
  assert.equal(keptOf({ ...RECORD, cv: word }, "New application").cv?.whose, "madeWord");
});

void test("Activity lists the job saved, then Applied for a move to Applied and Moved to for any other", () => {
  assert.deepEqual(keptOf(RECORD, "New application").events, [
    { kind: "saved", at: new Date("2026-12-01T09:00:00.000Z") },
    { kind: "applied", at: new Date("2026-12-02T10:00:00.000Z") },
    { kind: "moved", at: new Date("2026-12-03T15:00:00.000Z"), to: "interview" },
  ]);
});

const minutes = (activeMs: number) =>
  keptOf({ ...RECORD, activeMs }, "New application").activeMinutes;

void test("a record gives the whole minutes the person was active, and none for less than one", () => {
  assert.equal(minutes(59_999), undefined);
  assert.equal(minutes(60_000), 1);
  assert.equal(minutes(14 * 60_000 + 40_000), 14);
});

void test("a record of a job not read yet goes by the words for a new application, with nothing sent", () => {
  const unread: KeptRecord = {
    ...RECORD,
    application: { ...ROW, company: null, role: null, location: null, route: null },
    site: null,
    cv: null,
    answers: [],
    job: null,
    moves: [],
  };
  const kept = keptOf(unread, "New application");
  assert.deepEqual([kept.role, kept.company, kept.siteConfirmed], ["New application", "", false]);
  assert.deepEqual(
    ["location", "route", "site", "cv", "job"].filter((fact) => fact in kept),
    [],
  );
});

void test("a row keeps the day of its follow-up reminder, and has none without one", () => {
  const sent: ListedApplication = { ...ROW, status: "applied", followUpOn: "2026-12-30" };
  assert.equal(listedOf(sent, "New application").followUpOn, "2026-12-30");
  assert.equal("followUpOn" in listedOf(ROW, "New application"), false);
});

const opened = (status: ListedApplication["status"]) =>
  hrefOf(listedOf({ ...ROW, status }, "New application"));

void test("search dims sent and archived applications and closed postings in every status", () => {
  const statuses = [
    "inbox",
    "inProgress",
    "needsYou",
    "ready",
    "applied",
    "interview",
    "offer",
    "archived",
  ] as const;
  const dimmed = (postingClosedAt: string | null) =>
    statuses.filter((status) =>
      settled(listedOf({ ...ROW, status, postingClosedAt }, "New application")),
    );
  assert.deepEqual(dimmed(null), ["applied", "interview", "offer", "archived"]);
  assert.deepEqual(dimmed(ROW.changedAt), statuses);
});

void test("a row the agent works on opens the Workspace, and any other its record", () => {
  assert.deepEqual((["inProgress", "needsYou", "ready"] as const).map(opened), [
    "#workspace/3",
    "#workspace/3",
    "#workspace/3",
  ]);
  assert.deepEqual(
    (["inbox", "applied", "interview", "offer", "archived"] as const).map(opened),
    Array.from({ length: 5 }, () => "#applications/3"),
  );
});

void test("a record names each agent with its helpers, and nobody where none asked a helper", () => {
  const agent = {
    accountName: "Work",
    model: "gpt-6.2-sol",
    effort: null,
    serviceTier: null,
  };
  const helper = {
    id: 12,
    run: 4,
    task: "Check the gaps.",
    agent,
    asker: "agent",
    startedAt: "2026-12-02T09:00:00.000Z",
    workedFrom: "2026-12-02T09:00:00.000Z",
    endedAt: "2026-12-02T09:01:10.000Z",
    state: "finished",
    why: null,
    result: null,
  } as const;
  const { workers } = keptOf(
    { ...RECORD, workers: [{ agent, helpers: [helper] }] },
    "New application",
  );
  const named = { name: "Work", model: "gpt-6.2-sol", effort: null, serviceTier: null };
  assert.deepEqual(workers, [
    {
      agent: named,
      helpers: [{ id: 12, state: "finished", seconds: 70, task: "Check the gaps.", agent: named }],
    },
  ]);
  assert.equal("workers" in keptOf(RECORD, "New application"), false);
});

void test("the list and the record say which applications belong with one, and whether it can be forked", () => {
  const row = { ...ROW, forkable: true as const, family: "3", cameFrom: "3" };
  const { forkable, family, cameFrom } = listedOf(row, "New application");
  assert.deepEqual([forkable, family, cameFrom], [true, "3", "3"]);
  const alone = listedOf(ROW, "New application");
  assert.deepEqual(
    ["forkable" in alone, "family" in alone, "cameFrom" in alone],
    [false, false, false],
  );
  assert.equal(listedOf({ ...ROW, fork: true }, "New application").fork, true);
  const forks = { members: [], fork: true };
  assert.deepEqual(keptOf({ ...RECORD, family: forks }, "New application").forks, forks);
  assert.equal("forks" in keptOf(RECORD, "New application"), false);
});

void test("the record of a copy goes by the copy's own name", () => {
  const copy = {
    id: ROW.id,
    name: "Frontend Engineer (2)",
    company: null,
    status: "applied",
    cv: null,
    sent: null,
    cameFrom: "3",
    addedAt: ROW.changedAt,
  } as const;
  const kept = (fork: boolean) =>
    keptOf({ ...RECORD, family: { members: [copy], fork } }, "New application").role;
  assert.deepEqual([kept(true), kept(false)], [copy.name, ROW.role]);
});

void test("a row the agent works on says the step and the status the sidebar has read of it", () => {
  const statuses = ["inProgress", "inProgress", "applied"] as const;
  const rows = statuses.map((status, index) =>
    listedOf({ ...ROW, id: String(index + 1), status }, "New application"),
  );
  const stopped = { waiting: "stopped", status: "needsYou" } as const;
  const workingOn = rows.map((row) => ({ ...row, ...stopped }));
  const steps = (...entries: Parameters<typeof entry>[0][]) =>
    withSteps(rows, workingOn, { running: [], entries: entries.map((id) => entry(id)) }).map(
      ({ waiting, status }) => [waiting, status],
    );
  assert.deepEqual(steps(), [
    ["stopped", "needsYou"],
    ["stopped", "needsYou"],
    // One that was sent since says its own.
    [undefined, "applied"],
  ]);
  // One in the waiting line waits for the agent, whatever its last turn left.
  assert.deepEqual(steps("2")[1], [undefined, "inProgress"]);
  assert.deepEqual(withSteps(rows, [], undefined), rows);
});

void test("a row says that the agent works on it, or what it waits for as the sidebar does", () => {
  const status = "inProgress";
  const ids = ["1", "2", "3", "4", "5"];
  const rows = ids.map((id) => listedOf({ ...ROW, id, status }, "New application"));
  const entries = [entry("2"), entry("3", "restart"), entry("4", "forms", false)];
  const line = { running: ["1"], entries };
  const agents = withSteps(rows, [], line).map(({ agent }) => agent);
  assert.deepEqual(agents, [
    "works",
    { why: "turn", room: true },
    { why: "restart", room: true },
    { why: "forms", room: false },
    undefined,
  ]);
  const two = withSteps(rows, [], { running: ["1", "5"], entries: [] }).map(({ agent }) => agent);
  assert.deepEqual(two, ["works", undefined, undefined, undefined, "works"]);
  // What the person must do stays on the row while the agent works on beside it.
  const asked = rows.map((row) => ({ ...row, waiting: "helper" as const }));
  assert.equal(withSteps(rows, asked, line)[0]?.waiting, "helper");
  // A helper can work with no turn of the agent beside it.
  const helped = rows.map((row) => ({ ...row, helped: true as const }));
  assert.equal(withSteps(rows, helped, line)[4]?.agent, "works");
});

void test("in the waiting line a helper's work and its question win over the wait for a turn", () => {
  const row = listedOf({ ...ROW, status: "inProgress" }, "New application");
  const waits = { running: [], entries: [entry(row.id)] };
  const shown = (more: Partial<typeof row>) => {
    const [one] = withSteps([row], [{ ...row, ...more }], waits);
    return [one?.waiting, one?.status, one?.agent];
  };
  const turn = { why: "turn", room: true };
  assert.deepEqual(shown({ helped: true }), [undefined, "inProgress", "works"]);
  const asks = { waiting: "helper", status: "needsYou" } as const;
  assert.deepEqual(shown(asks), ["helper", "needsYou", turn]);
  // What its last turn left is answered by the turn it waits for, also while a helper works.
  const left = { waiting: "cvChanges", status: "needsYou" } as const;
  assert.deepEqual(shown(left), [undefined, "inProgress", turn]);
  assert.deepEqual(shown({ ...left, helped: true }), [undefined, "inProgress", "works"]);
});

const listed = (id: string, more: { agentAsks?: true; helped?: true } = {}) => ({ id, ...more });
const line = (...running: string[]) => ({ running, entries: [] });

void test("the application at work is one the page lists that does not stand still for an answer", () => {
  assert.equal(atWorkNow(undefined, []), undefined);
  assert.equal(atWorkNow(line(), [listed("1")]), undefined);
  assert.equal(atWorkNow(line("1"), [listed("2"), listed("1")]), "1");
  assert.equal(atWorkNow(line("1"), [listed("1", { agentAsks: true })]), undefined);
  // Of several it is the first one the page lists that works.
  const several = [listed("1", { agentAsks: true }), listed("3"), listed("2")];
  assert.equal(atWorkNow(line("1", "2", "3"), several), "3");
  // One the person deleted a moment ago can still be at work in the line, and opens nothing.
  assert.equal(atWorkNow(line("9"), [listed("1")]), undefined);
  // A helper works on beside a line with no turn, or with one that waits for an answer.
  assert.equal(atWorkNow(undefined, [listed("1"), listed("2", { helped: true })]), "2");
  const asks = listed("1", { agentAsks: true });
  assert.equal(atWorkNow(line("1"), [asks, listed("2", { helped: true })]), "2");
});
