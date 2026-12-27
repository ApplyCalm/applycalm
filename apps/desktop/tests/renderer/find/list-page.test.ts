// When a list offers to open the page it was read from. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { leadsBack, offersPage } from "../../../src/renderer/find/list-page.ts";

const PAGE = "https://jobs.example.com/jobs?q=maps";
const look = {
  page: PAGE,
  stage: "done",
  problem: null,
  unlinked: 0,
  goesOn: null,
  searched: false,
} as const;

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

void test("a reading that stopped early leads back to its page from its notice alone", () => {
  const elsewhere = "https://news.example.com/";
  const noted = `${PAGE}&selected=7`;
  for (const goesOn of ["taken", "away", "signIn"] as const) {
    const left = { ...look, goesOn };
    for (const onShow of [elsewhere, "https://jobs.example.com/job/7", "", undefined]) {
      assert.ok(leadsBack(left, onShow));
      assert.ok(!offersPage(left, onShow));
    }
    // A site may note the job looked at in the address of the list.
    assert.ok(!leadsBack(left, PAGE) && !leadsBack(left, noted));
    assert.ok(!offersPage(left, noted));
    // The jobs read before are still sorted.
    assert.ok(!leadsBack({ ...left, stage: "judging" }, elsewhere));
  }
  for (const goesOn of ["byHand", "empty"] as const) {
    const left = { ...look, goesOn };
    assert.ok(leadsBack(left, elsewhere) && !offersPage(left, elsewhere));
    // They showed the next jobs there themselves, and the press reads those.
    const next = "https://jobs.example.com/jobs/page/2";
    assert.ok(!leadsBack(left, next) && !offersPage(left, next));
  }
  assert.ok(!leadsBack({ ...look, goesOn: "more" }, elsewhere));
});
