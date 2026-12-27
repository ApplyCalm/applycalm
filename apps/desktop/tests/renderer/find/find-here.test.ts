// What came of a press on Find jobs here, once the person may have gone on (ARCHITECTURE §6.6).
import assert from "node:assert/strict";
import { test } from "node:test";
import { shownHere } from "../../../src/renderer/find/find-here.ts";

const why = (reason: "unreadable" | "private") => ({ kind: "refused", why: reason }) as const;
const ASK = {
  kind: "ask",
  site: "jobs.example.com",
  title: "Openings",
  address: "https://jobs.example.com/jobs",
} as const;

void test("an answer for a page the person left shows nothing on the next one", () => {
  for (const result of [why("private"), ASK, { kind: "busy", search: "2" } as const]) {
    assert.ok(shownHere(result, { route: true, page: true }), result.kind);
    assert.ok(!shownHere(result, { route: true, page: false }), result.kind);
    assert.ok(!shownHere(result, { route: false, page: true }), result.kind);
  }
});

void test("a page that moved on by itself still says that it could not be read", () => {
  assert.ok(shownHere(why("unreadable"), { route: true, page: false }));
  assert.ok(!shownHere(why("unreadable"), { route: false, page: false }));
});
