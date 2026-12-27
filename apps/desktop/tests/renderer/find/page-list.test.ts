// What the page says of the pages a web search listed (ARCHITECTURE §6.6). Made-up data only
// (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  gaveJobs,
  nextPage,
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
  ...given,
});
const jobs = (...ids: string[]) => ids.map((id) => ({ id }));

void test("the page to read next is the first unread one that asks for no password", () => {
  const pages = [page("1", { signIn: true }), page("2"), page("3", { jobs: 4 })];
  assert.equal(nextPage(pages)?.id, "2");
  assert.equal(nextPage([page("1", { signIn: true }), page("3", { jobs: 0 })]), undefined);
  assert.equal(unreadIn(pages), 2);
});

void test("the jobs a listed page gave are the newest of the list, and are told by its title", () => {
  const read = { found: 2, searched: false, jobs: jobs("9", "12", "10") };
  const pages = [page("1"), page("2", { jobs: 3, last: true })];
  const gave = gaveJobs({ ...read, pages });
  assert.deepEqual([gave?.title, [...(gave?.jobs ?? [])].toSorted()], ["Openings 2", ["10", "12"]]);
  // A page the person opened by themselves is no row, and a new search counts pages.
  assert.equal(gaveJobs({ ...read, pages: [page("1")] }), undefined);
  assert.equal(gaveJobs({ ...read, pages, searched: true }), undefined);
  assert.equal(gaveJobs({ ...read, pages, found: 0 }), undefined);
});

void test("with every job new none is marked, as no other stands beside them", () => {
  const pages = [page("2", { jobs: 2, last: true })];
  const gave = gaveJobs({ found: 2, searched: false, jobs: jobs("1", "2"), pages });
  assert.deepEqual([gave?.count, gave?.jobs.size], [2, 0]);
});

void test("the pane's head leaves the page of the list to its own row", () => {
  assert.ok(rowsHavePage({ pages: [page("1", { last: true })], searched: false }));
  assert.ok(rowsHavePage({ pages: [page("1")], searched: true }));
  assert.ok(!rowsHavePage({ pages: [page("1")], searched: false }));
  assert.ok(!rowsHavePage({ pages: [], searched: true }));
});

void test("a search that ended with no new page has something to say, and one at work has not", () => {
  assert.ok(searchEnded({ searched: true, stage: "failed" }));
  assert.ok(searchEnded({ searched: true, stage: "stopped" }));
  for (const stage of ["done", "searching"] as const)
    assert.ok(!searchEnded({ searched: true, stage }), stage);
  assert.ok(!searchEnded({ searched: false, stage: "failed" }));
});
