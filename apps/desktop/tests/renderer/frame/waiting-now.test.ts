// The one rule of what waits for the person, which the sidebar's count, the Applications page and
// Your turn share. Made-up applications.
import assert from "node:assert/strict";
import { test } from "node:test";
import { kindOf, waitingBySection, waitingNow } from "../../../src/renderer/frame/waiting-now.ts";
import type { Listed, Status, Waiting } from "../../../src/renderer/preview/model.ts";
import type { LineEntry } from "../../../src/shared/waiting-line.ts";

const NOW = new Date("2026-12-28T10:00:00.000Z");

const listed = (
  id: string,
  waiting?: Waiting,
  { status = "needsYou", minute = 0 }: { status?: Status; minute?: number } = {},
): Listed => ({
  id,
  role: `Role ${id}`,
  company: `Company ${id}`,
  status,
  changed: new Date(Date.UTC(2026, 11, 28, 9, minute)),
  ...(waiting === undefined ? {} : { waiting }),
});

const snoozed = (applicationId: string, snoozedUntil: string) => ({ applicationId, snoozedUntil });
const entry = (application: string): Pick<LineEntry, "application"> => ({ application });

const ids = (rows: readonly Listed[]) => rows.map(({ id }) => id);

void test("an application waits for the person while it names a next step for them", () => {
  const workingOn = [listed("1", "cvChanges"), listed("2"), listed("3", "stopped")];
  assert.deepEqual(ids(waitingNow({ workingOn, now: NOW })), ["1", "3"]);
});

void test("one put aside until later waits again once that time came", () => {
  const workingOn = [listed("1", "question"), listed("2", "question")];
  const threads = [
    snoozed("1", "2026-12-28T12:00:00.000Z"),
    snoozed("2", "2026-12-28T09:59:00.000Z"),
  ];
  assert.deepEqual(ids(waitingNow({ workingOn, threads, now: NOW })), ["2"]);
});

void test("one in the waiting line waits for the agent, unless its helper waits for a yes", () => {
  const workingOn = [listed("1", "form"), listed("2", "helper"), listed("3", "form")];
  const line = { entries: [entry("1"), entry("2")] };
  assert.deepEqual(ids(waitingNow({ workingOn, line, now: NOW })), ["2", "3"]);
});

void test("the one that waited longest comes first, from when it came to wait", () => {
  const workingOn = [
    listed("1", "question", { minute: 30 }),
    { ...listed("2", "question", { minute: 5 }), askedAt: new Date("2026-12-28T09:40:00.000Z") },
    listed("3", "question", { minute: 10 }),
  ];
  assert.deepEqual(ids(waitingNow({ workingOn, now: NOW })), ["3", "1", "2"]);
});

const place = (waiting: Waiting) => kindOf({ waiting, status: "needsYou" });

void test("every step the app names has a place, and none is left out", () => {
  for (const waiting of ["site", "portal", "frameSite"] as const)
    assert.equal(place(waiting), "addresses");
  assert.equal(place("cvChanges"), "changes");
  assert.equal(place("question"), "questions");
  assert.equal(place("ready"), "ready");
  const others = ["fit", "approval", "suggestion", "helper", "page", "form", "refill"] as const;
  const stops = ["goAhead", "stopped", "noCv", "tryAgain", "provider", "savedStatus"] as const;
  for (const waiting of [...others, ...stops]) assert.equal(place(waiting), "rest");
  assert.equal(kindOf({ waiting: "savedStatus", status: "ready" }), "ready");
});

void test("the places come in the order the person goes through them", () => {
  const rows = [listed("1", "ready", { status: "ready" }), listed("2", "site"), listed("3", "fit")];
  const sections = waitingBySection(waitingNow({ workingOn: rows, now: NOW }));
  assert.deepEqual(
    sections.map(({ kind, rows: held }) => [kind, ids(held)]),
    [
      ["addresses", ["2"]],
      ["changes", []],
      ["questions", []],
      ["ready", ["1"]],
      ["rest", ["3"]],
    ],
  );
});
