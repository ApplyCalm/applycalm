// The text of a problem report, and when a press waits for the person to read what it may hold.
import assert from "node:assert/strict";
import { test } from "node:test";
import { bodyOf, NO_REPORT, reportOf, tellsMore } from "../../../src/renderer/report/draft.ts";
import { PART_MAX, ProblemReportSchema } from "../../../src/shared/problem-report.ts";
import { Schema } from "effect";

const HEADINGS = { happened: "What happened", expected: "What should", details: "Details" };

void test("the text holds each part under its heading, the details as they are", () => {
  const parts = { happened: " It *stops*.\n", expected: "It goes on.", details: "Node: 26\n  a" };
  assert.equal(
    bodyOf(parts, HEADINGS),
    "### What happened\n\nIt *stops*.\n\n### What should\n\nIt goes on.\n\n### Details\n\n```text\nNode: 26\n  a\n```",
  );
});

void test("an empty part leaves its heading out", () => {
  const parts = { happened: "It stops.", expected: "  \n", details: "" };
  assert.equal(bodyOf(parts, HEADINGS), "### What happened\n\nIt stops.");
  assert.equal(bodyOf({ ...parts, happened: "" }, HEADINGS), "");
});

void test("details that hold a code mark stay in one block", () => {
  const body = bodyOf({ happened: "", expected: "", details: "a\n```\n````b" }, HEADINGS);
  assert.equal(body, "### Details\n\n`````text\na\n```\n````b\n`````");
});

void test("the longest report of any text is one the app takes", () => {
  const longest = "`".repeat(PART_MAX);
  const draft = { title: " A title ", happened: longest, expected: longest, details: longest };
  const report = reportOf(draft, HEADINGS);
  assert.equal(report.title, "A title");
  assert.ok(Schema.is(ProblemReportSchema)(report));
  assert.deepEqual(reportOf(NO_REPORT, HEADINGS), { title: "", body: "" });
});

void test("a check tells more only when it says what the person has not read", () => {
  const plain = { whole: true, mayHold: [], knewPerson: true };
  assert.equal(tellsMore(plain, undefined), false);
  assert.equal(tellsMore({ ...plain, whole: false }, undefined), true);
  assert.equal(tellsMore({ ...plain, whole: false }, { ...plain, whole: false }), false);
  assert.equal(tellsMore({ ...plain, mayHold: ["email"] }, plain), true);
  assert.equal(
    tellsMore({ ...plain, mayHold: ["email"] }, { ...plain, mayHold: ["email", "link"] }),
    false,
  );
  assert.equal(tellsMore(plain, { whole: false, mayHold: ["link"], knewPerson: false }), false);
  const unread = { ...plain, knewPerson: false };
  assert.equal(tellsMore(unread, plain), true);
  assert.equal(tellsMore(unread, undefined), true);
  assert.equal(tellsMore(unread, unread), false);
});
