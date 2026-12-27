// When a list offers to open the page it was read from. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { offersPage } from "../../../src/renderer/find/list-page.ts";

const PAGE = "https://jobs.example.com/jobs?q=maps";
const look = { page: PAGE, stage: "done", problem: null, unlinked: 0 } as const;

void test("the page of a list is offered while another page is on show, or none", () => {
  assert.ok(offersPage(look, undefined));
  assert.ok(offersPage(look, "https://jobs.example.com/jobs?q=maps&page=2"));
  assert.ok(!offersPage(look, PAGE));
});

void test("nothing is offered before a page was read, while one is, or on one with no jobs", () => {
  assert.ok(!offersPage({ ...look, page: null }, undefined));
  assert.ok(!offersPage({ ...look, stage: "searching" }, undefined));
  assert.ok(!offersPage({ ...look, stage: "reading" }, undefined));
  assert.ok(!offersPage({ ...look, stage: "judging" }, undefined));
  const empty = { ...look, stage: "failed", problem: "noList" } as const;
  assert.ok(!offersPage(empty, undefined));
  // Its jobs have no links, so the person opens one there by hand.
  assert.ok(offersPage({ ...empty, unlinked: 3 }, undefined));
});
