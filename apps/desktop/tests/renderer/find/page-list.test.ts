// What the page says of the pages a web search listed (ARCHITECTURE §6.6). Made-up data only
// (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  canLookAgain,
  gaveJobs,
  lookedAgain,
  missedIn,
  nextPage,
  nothingNew,
  pagesShown,
  rowsHavePage,
  searchEnded,
  unreadIn,
} from "../../../src/renderer/find/page-list.ts";
import type { ListedPage } from "../../../src/shared/find-jobs.ts";

const page = (id: string, given: Partial<ListedPage> = {}): ListedPage => ({
  id,
  title: `Openings ${id}`,
  site: "jobs.example.com",
  why: "",
  jobs: null,
  last: false,
  signIn: false,
  own: false,
  trouble: null,
  ...given,
});

void test("the page to read next is the first unread one that asks for no password", () => {
  const pages = [page("1", { signIn: true }), page("2"), page("3", { jobs: 4 })];
  assert.equal(nextPage(pages)?.id, "2");
  assert.equal(nextPage([page("1", { signIn: true }), page("3", { jobs: 0 })]), undefined);
  assert.equal(unreadIn(pages), 2);
});

void test("the new jobs of a listed page are told by its title", () => {
  const read = { found: 2, searched: false, againOf: null };
  const pages = [page("1"), page("2", { jobs: 3, last: true })];
  assert.deepEqual(gaveJobs({ ...read, pages }), { title: "Openings 2", count: 2 });
  // The only page, which the person opened by themselves, is no row. A new search counts pages, and
  // a look again the new jobs of all of them.
  const own = [page("1", { jobs: 2, last: true, own: true })];
  assert.equal(gaveJobs({ ...read, pages: own }), undefined);
  assert.equal(gaveJobs({ ...read, pages, againOf: 2 }), undefined);
  assert.equal(gaveJobs({ ...read, pages, searched: true }), undefined);
  assert.equal(gaveJobs({ ...read, pages, found: 0 }), undefined);
});

void test("a page the person opened by themselves stands with the others, and alone in the head", () => {
  const own = page("1", { jobs: 2, last: true, own: true });
  assert.deepEqual(pagesShown([own]), []);
  assert.ok(!rowsHavePage([own]));
  assert.equal(pagesShown([own, page("2")]).length, 2);
  assert.equal(pagesShown([page("2")]).length, 1);
});

void test("a search can be looked at again once a page of it was read", () => {
  assert.ok(!canLookAgain({ pages: [page("1")] }));
  assert.ok(canLookAgain({ pages: [page("1"), page("2", { jobs: 0 })] }));
});

void test("a look again says how it ended until the next step, with the pages it could not read", () => {
  const done = { stage: "done", againOf: 2 } as const;
  assert.ok(lookedAgain(done));
  assert.ok(!lookedAgain({ ...done, againOf: null }));
  assert.ok(!lookedAgain({ ...done, stage: "reading" }));
  const pages = [
    page("1", { jobs: 2, trouble: "notOpened" }),
    page("2", { jobs: 2, signIn: true }),
    page("3", { jobs: 2 }),
    // Nobody looked at it before, so its own row says all.
    page("4", { signIn: true }),
  ];
  assert.equal(missedIn(pages), 2);
});

void test("nothing is new only once the person has seen what an earlier look found too", () => {
  const ended = { stage: "done", againOf: 1, problem: "nothingNew", jobs: [] } as const;
  assert.ok(nothingNew(ended));
  assert.ok(!nothingNew({ ...ended, problem: null }));
  assert.ok(!nothingNew({ ...ended, againOf: null }));
});

void test("the pane's head leaves the page of the list to its own row", () => {
  assert.ok(rowsHavePage([page("2"), page("1", { last: true })]));
  // The person opened it by themselves, so no row leads back to it.
  assert.ok(!rowsHavePage([page("1")]));
  assert.ok(!rowsHavePage([]));
});

void test("a search that ended with no new page has something to say, and one at work has not", () => {
  assert.ok(searchEnded({ searched: true, stage: "failed" }));
  assert.ok(searchEnded({ searched: true, stage: "stopped" }));
  for (const stage of ["done", "searching"] as const)
    assert.ok(!searchEnded({ searched: true, stage }), stage);
  assert.ok(!searchEnded({ searched: false, stage: "failed" }));
});
