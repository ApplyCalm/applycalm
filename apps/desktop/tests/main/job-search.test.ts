// Which page a search turn's answer names (ARCHITECTURE §5, step 2): the address it ends with,
// only when one of its searches listed that exact address, as the owner chose on 2026-12-08.
import assert from "node:assert/strict";
import { test } from "node:test";
import { answeredPage } from "../../src/main/job-search.ts";

// Made-up data only (AGENTS.md, rule 8).
const POSTING = "https://orchard-lane.example/careers/support-engineer";
const BOARD = "https://jobs.example.com/orchard-lane/support";
const LISTED = [BOARD, POSTING];

void test("an answer that is one listed address, and nothing else, names that page", () => {
  assert.deepEqual(answeredPage(POSTING, LISTED), { kind: "found", link: POSTING });
  assert.deepEqual(answeredPage(`\n ${BOARD} \n`, LISTED), { kind: "found", link: BOARD });
});

void test("an address no search listed names no page, however close it is to one", () => {
  for (const answer of [
    "https://orchard-lane.example/careers/support",
    `${POSTING}/`,
    `${POSTING}?ref=search`,
    POSTING.replace("https://", "http://"),
    POSTING.replace("orchard-lane", "Orchard-Lane"),
    POSTING.replace("https://", ""),
  ])
    assert.deepEqual(answeredPage(answer, LISTED), { kind: "noPage" });
});

void test("words around the address, the word NONE, or no answer at all name no page", () => {
  for (const answer of [
    `The posting is at ${POSTING}`,
    `${POSTING} ${BOARD}`,
    "NONE",
    "",
    undefined,
  ])
    assert.deepEqual(answeredPage(answer, LISTED), { kind: "noPage" });
});

void test("a listed address the tab may not open names no page", () => {
  for (const address of [
    "file:///Users/rana/cv.pdf",
    "javascript:alert(1)",
    "https://rana:secret@orchard-lane.example/careers",
    "orchard-lane.example/careers/support-engineer",
    `https://orchard-lane.example/${"a".repeat(2000)}`,
  ])
    assert.deepEqual(answeredPage(address, [address]), { kind: "noPage" });
});

void test("a turn whose searches listed no address at all says so, whatever it answered", () => {
  assert.deepEqual(answeredPage(POSTING, []), { kind: "noResults" });
  assert.deepEqual(answeredPage("NONE", []), { kind: "noResults" });
  assert.deepEqual(answeredPage(undefined, []), { kind: "noResults" });
});
