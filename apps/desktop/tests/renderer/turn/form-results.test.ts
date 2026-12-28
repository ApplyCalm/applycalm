// The lines that say what came of one answer for several forms. Made-up data only.
import assert from "node:assert/strict";
import { test } from "node:test";
import { leadsThere, resultLines } from "../../../src/renderer/turn/form-results.ts";
import type { AnswerCame, FormCame } from "../../../src/renderer/turn/use-shared-answers.ts";

const form = (id: string, came: AnswerCame): FormCame => ({
  row: {
    id,
    waiting: "question",
    role: "Map Designer",
    company: `Employer ${id}`,
    status: "needsYou",
    changed: new Date("2026-12-28T10:00:00.000Z"),
  },
  ask: { application: id, number: 1, at: "", question: "Notice period?", draft: "" },
  came,
  given: { text: "One month", save: false },
});
const kept = (next: "goesOn" | "waits" | "more"): AnswerCame => ({
  how: "kept",
  next,
  saved: false,
});

void test("forms with one result share a line, and each that failed has its own", () => {
  const lines = resultLines(
    [
      form("1", kept("goesOn")),
      form("2", { how: "failed" }),
      form("3", kept("waits")),
      form("4", { how: "failed" }),
      form("5", kept("goesOn")),
      form("6", { how: "already" }),
      form("7", { how: "failed" }),
    ],
    {
      // The first one came into the line since it was read, and the last was put aside.
      next: (after, application) => (application === "1" ? "waits" : after),
      aside: (application) => application === "7",
    },
  );
  assert.deepEqual(
    lines.map(({ result, forms }) => [result, forms.map(({ row }) => row.id).join("+")]),
    [
      ["waits", "1+3"],
      ["failed", "2"],
      ["failed", "4"],
      ["goesOn", "5"],
      ["already", "6"],
      ["aside", "7"],
    ],
  );
});

void test("a form that asks more or took no answer leads to its application", () => {
  const leads = (["more", "already", "gone", "unread", "aside"] as const).every(leadsThere);
  assert.ok(leads && !leadsThere("goesOn") && !leadsThere("failed"));
});
