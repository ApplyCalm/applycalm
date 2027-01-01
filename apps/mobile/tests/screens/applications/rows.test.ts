// What a row of Applications says, and which rows each choice over the list shows.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { NeedsYou } from "@applycalm/core/phone-link/messages";
import type { Listed } from "@applycalm/core/phone-side/application-list";
import {
  chosenRows,
  countsOf,
  joined,
  othersOf,
  type Row,
} from "../../../src/screens/applications/rows.ts";

const listed = (application: string, more: Partial<Listed> = {}): Listed => ({
  application,
  company: `Company ${application}`,
  role: "Shop manager",
  status: "inProgress",
  changedAt: "2026-12-25T09:00:00.000Z",
  ...more,
});
const named = (application: string) => ({
  application,
  company: `Company ${application}`,
  role: "Shop manager",
});
const need = (application: string, kind: NeedsYou["waiting"][number]["kind"]) => ({
  ...named(application),
  kind,
  key: kind,
});
const entry = (application: string) => ({
  ...named(application),
  why: "turn" as const,
  room: true,
});
const LISTED = [
  listed("1"),
  listed("2", { status: "ready" }),
  listed("3"),
  listed("4", { status: "applied" }),
  listed("5", { status: "offer" }),
  listed("6", { status: "archived" }),
  listed("7", { status: "inbox", closed: true }),
  listed("8"),
];
const NOW = {
  waiting: [need("1", "question"), need("2", "ready")],
  line: { running: named("3"), entries: [entry("8")] },
};
const rows = () => joined(LISTED, NOW);
const STATUSES: readonly Listed["status"][] = [
  "inbox",
  "inProgress",
  "needsYou",
  "ready",
  "applied",
  "interview",
  "offer",
  "archived",
];
const numbers = (some: readonly Row[]) => some.map(({ application }) => application).join();

void test("a row says what waits first, then what the agent does, then its status", () => {
  assert.deepEqual(
    rows().map(({ says }) => says),
    [
      { kind: "needs", lines: ["question"] },
      { kind: "needs", lines: ["ready"] },
      { kind: "working" },
      { kind: "status", status: "applied" },
      { kind: "status", status: "offer" },
      { kind: "status", status: "archived" },
      { kind: "closed" },
      { kind: "inLine", says: { kind: "startsAfter", name: "Company 3" } },
    ],
  );
});

void test("an application the person already asked the agent to go on with waits in the line", () => {
  const now = { waiting: [need("8", "failed")], line: NOW.line };
  assert.deepEqual(joined([listed("8")], now)[0]?.says, {
    kind: "inLine",
    says: { kind: "startsAfter", name: "Company 3" },
  });
});

void test("the agent can be at work with no line, and an application at work can be quiet", () => {
  const atWork = [{ ...named("1"), working: true as const }, named("3")];
  assert.deepEqual(
    joined([listed("1"), listed("3")], { waiting: [], atWork }).map(({ says }) => says),
    [{ kind: "working" }, { kind: "status", status: "inProgress" }],
  );
});

void test("each application the agent works on says so", () => {
  const line = { ...NOW.line, alsoRunning: [named("1")] };
  const says = joined([listed("1"), listed("3")], { waiting: [], line }).map((one) => one.says);
  assert.deepEqual(says, [{ kind: "working" }, { kind: "working" }]);
});

void test("each choice shows its own rows, and Archived stays out of All", () => {
  assert.equal(numbers(chosenRows(rows(), "all", "")), "1,2,3,4,5,7,8");
  assert.equal(numbers(chosenRows(rows(), "needsYou", "")), "1,2");
  assert.equal(numbers(chosenRows(rows(), "working", "")), "3,8");
  assert.equal(numbers(chosenRows(rows(), "sent", "")), "4,5");
  assert.equal(numbers(chosenRows(rows(), "archived", "")), "6");
  assert.deepEqual(countsOf(rows()), { all: 7, needsYou: 2, working: 2, sent: 2 });
});

void test("the other statuses that have an application stand behind More, with their counts", () => {
  assert.deepEqual(othersOf(rows(), "all"), [
    { status: "inbox", count: 1 },
    { status: "inProgress", count: 3 },
    { status: "ready", count: 1 },
    { status: "closed", count: 1 },
    { status: "applied", count: 1 },
    { status: "offer", count: 1 },
    { status: "archived", count: 1 },
  ]);
  // The one that is chosen stays, also once its last application left it.
  assert.deepEqual(othersOf([], "interview"), [{ status: "interview", count: 0 }]);
});

void test("a row that says it needs the person is under Needs you, also when nothing waits", () => {
  // Its phone was removed, so the computer tells nothing of it as waiting.
  const some = joined(
    [listed("1", { status: "needsYou" }), listed("2", { status: "needsYou", closed: true })],
    { waiting: [] },
  );
  assert.equal(numbers(chosenRows(some, "needsYou", "")), "1");
  assert.equal(countsOf(some).needsYou, 1);
  assert.equal(numbers(chosenRows(some, "closed", "")), "2");
  assert.deepEqual(othersOf(some, "all"), [{ status: "closed", count: 1 }]);
});

void test("no status, open or closed, is under All alone", () => {
  for (const status of STATUSES)
    for (const closed of [true, undefined]) {
      const some = joined([listed("1", { status, ...(closed ? { closed } : {}) })], {
        waiting: [],
      });
      const counts = countsOf(some);
      const own = counts.needsYou + counts.working + counts.sent + othersOf(some, "all").length;
      assert.ok(own > 0, `${status}, ${closed ? "closed" : "open"}`);
    }
});

void test("a search takes the company or the role, in either language, and under All also Archived", () => {
  const some = joined(
    [
      listed("1", { company: "Café Orchard" }),
      listed("2", { company: "مكتبة المِيناء", role: "مدير متجر" }),
      listed("3", { company: "Orchard Lane", status: "archived" }),
      listed("4", { company: null, role: null }),
    ],
    { waiting: [] },
  );
  assert.equal(numbers(chosenRows(some, "all", "orchard")), "1,3");
  assert.equal(numbers(chosenRows(some, "all", " cafe ")), "1");
  assert.equal(numbers(chosenRows(some, "all", "الميناء")), "2");
  assert.equal(numbers(chosenRows(some, "all", "متجر")), "2");
  assert.equal(numbers(chosenRows(some, "sent", "orchard")), "");
});

void test("every word of a search has to be there, in the company or in the role", () => {
  const some = joined([listed("1", { company: "Orchard Lane", role: "Shop manager" })], {
    waiting: [],
  });
  assert.equal(chosenRows(some, "all", "manager orchard").length, 1);
  assert.equal(chosenRows(some, "all", "manager harbour").length, 0);
});
